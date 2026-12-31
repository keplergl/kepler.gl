// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DatabaseAdapter, DatabaseConnection} from '@kepler.gl/utils';

import {dropTableIfExists, quoteTableName} from './duckdb-table-utils';

type SqlTableEntry = {
  name: string;
  /** Dataset label the name was made from. Undefined for a table Kepler did not create. */
  label?: string;
  datasetId?: string;
  /** Id of the DuckDB table that holds the dataset's rows in the order the map has them. */
  tableId?: number;
  users: Set<SqlTable>;
  /** Users that refer to the table by its exact name. It can't be renamed while there are any. */
  pins: Set<SqlTable>;
};

/** A dataset's link to its SQL table. Copies of a Kepler table share this object. */
export type SqlTable = {db: DatabaseAdapter; entry: SqlTableEntry};

type SqlTableSource = {datasetId?: string; label: string; duckdbTableName?: string};

const registries = new WeakMap<DatabaseAdapter, Map<string, SqlTableEntry>>();
const locks = new WeakMap<DatabaseAdapter, Promise<void>>();
const releaseListeners = new Set<() => void>();

function getEntries(db: DatabaseAdapter): Map<string, SqlTableEntry> {
  let entries = registries.get(db);
  if (!entries) {
    entries = new Map();
    registries.set(db, entries);
  }
  return entries;
}

/**
 * DuckDB's id of a table. It changes when the table is replaced or when its name or columns
 * change, and stays the same when only rows change. Undefined if it can't be read, because
 * datasets must load without it.
 */
export async function getSqlTableId(
  c: DatabaseConnection,
  name: string
): Promise<number | undefined> {
  try {
    const result = await c.query(
      `SELECT table_oid::INTEGER AS id FROM duckdb_tables()
       WHERE database_name = current_database() AND schema_name = current_schema()
         AND lower(table_name) = lower('${name.replace(/'/g, "''")}')`
    );
    return result.getChild('id')?.get(0) ?? undefined;
  } catch {
    return undefined;
  }
}

/** DuckDB identifiers are case-insensitive. */
const toKey = (name: string) => quoteTableName(name).toLowerCase();

/**
 * Wait for earlier imports, drops and renames in the database to finish, and hold back
 * later ones. A drop could otherwise remove a table that is being imported again.
 * @returns A function that lets the next operation start.
 */
export async function lockSqlTables(db: DatabaseAdapter): Promise<() => void> {
  const previous = locks.get(db) ?? Promise.resolve();
  let unlock: () => void = () => undefined;
  const current = new Promise<void>(resolve => {
    unlock = resolve;
  });
  locks.set(
    db,
    previous.then(() => current)
  );
  await previous;
  return unlock;
}

async function getUnusedName(
  c: DatabaseConnection,
  entries: Map<string, SqlTableEntry>,
  {datasetId, label}: SqlTableSource
): Promise<string> {
  // A dataset that is loaded again under the same id replaces its own table.
  const isOwn = (entry: SqlTableEntry) =>
    entry.label !== undefined && entry.datasetId === datasetId;
  const labelEntry = entries.get(toKey(label));
  if (!labelEntry || isOwn(labelEntry)) return label;

  // Do not overwrite tables created in the SQL editor with a made-up name.
  const tables = await c.query('SHOW TABLES;');
  const existing = new Set(Array.from(tables.getChildAt(0) ?? [], name => toKey(String(name))));
  for (let index = 1; ; index++) {
    const name = `${label}_${index}`;
    const entry = entries.get(toKey(name));
    if (entry ? isOwn(entry) : !existing.has(toKey(name))) return name;
  }
}

/**
 * Reserve a SQL table for a dataset. The first dataset with a label gets the label
 * as the table name, and later ones get a numeric suffix. Call it with the lock held.
 * @param current The dataset's existing link. Its table is kept while the label is the same.
 */
export async function claimSqlTable(
  db: DatabaseAdapter,
  c: DatabaseConnection,
  source: SqlTableSource,
  current?: SqlTable
): Promise<SqlTable> {
  const {datasetId, label, duckdbTableName} = source;
  const entries = getEntries(db);

  if (current?.db === db && current.entry.users.has(current)) {
    const {entry} = current;
    const isUnchanged = duckdbTableName
      ? toKey(duckdbTableName) === toKey(entry.name)
      : entry.label === label && entry.datasetId === datasetId;
    if (isUnchanged) {
      if (duckdbTableName) entry.pins.add(current);
      return current;
    }
  }

  const name = duckdbTableName ?? (await getUnusedName(c, entries, source));
  let entry = entries.get(toKey(name));
  if (!entry) {
    entry = {
      name,
      datasetId,
      users: new Set(),
      pins: new Set(),
      ...(duckdbTableName ? {} : {label})
    };
    entries.set(toKey(name), entry);
  }

  if (current && current.entry === entry) {
    // Still the same table: only the letter case of the label changed, or this link was
    // released while another map kept the table.
    entry.label = label;
    entry.users.add(current);
    return current;
  }
  if (current) {
    await unlinkSqlTable(c, current);
    // Keep the shared object, so copies of the Kepler table follow the new link.
    Object.assign(current, {db, entry});
  }
  const sqlTable = current ?? {db, entry};
  entry.users.add(sqlTable);
  if (duckdbTableName) entry.pins.add(sqlTable);
  return sqlTable;
}

/**
 * Stop using a SQL table, and drop it if Kepler created it and no other dataset uses it.
 * Call it with the lock held.
 */
export async function unlinkSqlTable(c: DatabaseConnection, sqlTable: SqlTable): Promise<void> {
  const {db, entry} = sqlTable;
  if (!entry.users.delete(sqlTable)) return;
  entry.pins.delete(sqlTable);

  const entries = getEntries(db);
  if (!entry.users.size) {
    entries.delete(toKey(entry.name));
    if (entry.label !== undefined) await dropTableIfExists(c, entry.name);
  }
  if (entry.label !== undefined) await passLabelOn(c, entries, entry.label);
}

/**
 * Give a label that no table uses anymore to the next dataset that has it. This keeps
 * the label working after a file is replaced by a newer one with the same name.
 */
async function passLabelOn(
  c: DatabaseConnection,
  entries: Map<string, SqlTableEntry>,
  freeLabel: string
): Promise<void> {
  const labelKey = toKey(freeLabel);
  if (entries.has(labelKey)) return;
  const next = [...entries.values()].find(
    ({label, pins}) => label !== undefined && !pins.size && toKey(label) === labelKey
  );
  if (!next?.label) return;
  try {
    const tableId = next.tableId === undefined ? undefined : await getSqlTableId(c, next.name);
    await c.query(
      `ALTER TABLE ${quoteTableName(next.name)} RENAME TO ${quoteTableName(next.label)};`
    );
    entries.delete(toKey(next.name));
    next.name = next.label;
    entries.set(labelKey, next);
    if (tableId !== undefined && tableId === next.tableId) {
      next.tableId = await getSqlTableId(c, next.name);
    }
  } catch (error) {
    // For example, a view depends on the table. It stays available under its current name.
    console.error('Renaming table failed', next.name, error);
  }
}

/** Release the SQL table of a dataset that left the map. */
export async function releaseSqlTable(sqlTable: SqlTable): Promise<void> {
  const unlock = await lockSqlTables(sqlTable.db);
  try {
    const c = await sqlTable.db.connect();
    try {
      await unlinkSqlTable(c, sqlTable);
    } finally {
      await c.close();
    }
  } catch (error) {
    console.error('Releasing table failed', sqlTable.entry.name, error);
  } finally {
    unlock();
  }
  releaseListeners.forEach(listener => listener());
}

/** Get notified after a removed dataset released its SQL table. Returns a function to unsubscribe. */
export function onSqlTableReleased(listener: () => void): () => void {
  releaseListeners.add(listener);
  return () => {
    releaseListeners.delete(listener);
  };
}
