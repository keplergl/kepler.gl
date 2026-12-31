// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

type CustomOperation = (pointIndices: number[], ...args: unknown[]) => unknown;

/** Categories of one aggregation channel, in the order the aggregator met them. */
class CategoryTable {
  categories: unknown[] = [];
  private indices = new Map<unknown, number>();

  encode(value: unknown): number {
    if (typeof value === 'number') return value;
    if (value === null || value === undefined) return NaN;
    let index = this.indices.get(value);
    if (index === undefined) {
      index = this.categories.length;
      this.categories.push(value);
      this.indices.set(value, index);
    }
    return index;
  }

  decode(value: number): unknown {
    // A channel without categories holds plain numbers.
    return this.categories.length && Number.isFinite(value) ? this.categories[value] : value;
  }
}

/**
 * Let a deck.gl CPUAggregator aggregate to categories, such as the most common text value.
 * deck.gl keeps results in a Float32Array, which turns text into NaN. Store the index of each
 * category instead, and turn it back into the category when the bins are read.
 */
export function supportCategories<AggregatorT>(aggregator: AggregatorT): AggregatorT {
  const target = aggregator as any;
  const setProps = target.setProps.bind(target);
  const getBin = target.getBin.bind(target);
  // Operations can be replaced without a new aggregation, so the bins keep the table
  // that they were written with.
  let nextTables: CategoryTable[] = [];
  const tables: CategoryTable[] = [];

  target.setProps = props => {
    const {customOperations, onUpdate} = props;
    const nextProps = {...props};
    if (customOperations) {
      nextTables = customOperations.map(() => new CategoryTable());
      const currentTables = nextTables;
      nextProps.customOperations = customOperations.map(
        (operation: CustomOperation | null | undefined, channel: number) =>
          operation &&
          ((...args: Parameters<CustomOperation>) =>
            currentTables[channel].encode(operation(...args)))
      );
    }
    if (onUpdate) {
      nextProps.onUpdate = ({channel}: {channel: number}) => {
        tables[channel] = nextTables[channel];
        onUpdate({channel});
      };
    }
    setProps(nextProps);
  };

  target.getBin = (index: number) => {
    const bin = getBin(index);
    return (
      bin && {
        ...bin,
        value: bin.value.map((value, channel) => tables[channel]?.decode(value) ?? value)
      }
    );
  };

  return aggregator;
}
