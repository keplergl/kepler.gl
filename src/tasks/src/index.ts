// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import Task from '@kepler.gl/tasks-core';
import {
  readFileInBatches,
  processFileData,
  expandZipArchive,
  reparseWithColumnTypes
} from '@kepler.gl/processors';

export {
  Task,
  taskCreator,
  taskMiddleware,
  withTask,
  withTasks,
  getGlobalTaskQueue,
  disableStackCapturing,
  drainTasksForTesting,
  succeedTaskInTest,
  errorTaskInTest,
  succeedTaskWithValues,
  simulateTask,
  reportTasksForTesting,
  all,
  allSettled,
  fromPromiseWithProgress
} from '@kepler.gl/tasks-core';
export type {TaskDescriptor} from '@kepler.gl/tasks-core';

export const LOAD_FILE_TASK = Task.fromPromise(
  ({file, fileCache, loaders, loadOptions, companionFiles, fileName}) =>
    readFileInBatches({
      file,
      fileCache,
      loaders,
      loadOptions,
      companionFiles,
      ...(fileName ? {fileName} : {})
    }),
  'LOAD_FILE_TASK'
);

/** Unpack a zip before the load queue decides how many datasets it contains. */
export const EXPAND_ZIP_TASK = Task.fromPromise(
  ({file, extensions}: {file: File; extensions?: string[]}) => expandZipArchive(file, extensions),
  'EXPAND_ZIP_TASK'
);

export const PROCESS_FILE_DATA = Task.fromPromise(processFileData, 'PROCESS_FILE_CONTENT');

/** Parse a staged file again with the column types the user chose. */
export const REPARSE_FILE_TASK = Task.fromPromise(reparseWithColumnTypes, 'REPARSE_FILE_TASK');

export const LOAD_MAP_STYLE_TASK = Task.fromPromise(async ({url, id}) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw await response.text();
  }
  const style = await response.json();
  if (!style) {
    throw new Error('Map style response is empty');
  }
  return {id, style};
}, 'LOAD_MAP_STYLE_TASK');

/**
 * task to upload file to cloud provider
 */
export const EXPORT_FILE_TO_CLOUD_TASK = Task.fromPromise(
  ({provider, payload}) => provider.uploadMap(payload),

  'EXPORT_FILE_TO_CLOUD_TASK'
);

export const LOAD_CLOUD_MAP_TASK = Task.fromPromise(
  ({provider, payload}) => provider.downloadMap(payload),

  'LOAD_CLOUD_MAP_TASK'
);

/**
 *  task to dispatch a function as a task
 */
export const ACTION_TASK = Task.fromCallback(
  (_, cb) => cb(),

  'ACTION_TASK'
);

export const DELAY_TASK = Task.fromCallback(
  (delay, cb) => window.setTimeout(() => cb(), delay),

  'DELAY_TASK'
);

export const UNWRAP_TASK = Task.fromPromise(
  promise => promise,

  'UNWRAP'
);

export default Task;
