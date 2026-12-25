// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const {compareRounds, toAnnotations, toMarkdown} = require('./report');

const rounds = (base, head) =>
  base.map((time, i) => ({base: {load: {time}}, head: {load: {time: head[i]}}}));
const statusOf = (...args) => compareRounds(rounds(...args), 0.3)[0].status;

describe('data pipeline benchmark report', () => {
  test('flags a slowdown above the threshold', () => {
    const [result] = compareRounds(rounds([100, 100, 100], [150, 152, 148]), 0.3);
    expect(result).toMatchObject({status: 'regression', base: 100, head: 150});
    expect(result.change).toBeCloseTo(0.5);
  });

  test('ignores slowdowns below the threshold and speedups', () => {
    expect(statusOf([100, 100, 100], [120, 120, 120])).toBe('ok');
    expect(statusOf([100, 100, 100], [50, 50, 50])).toBe('ok');
  });

  test('compares within a round when the machine changes speed', () => {
    expect(statusOf([100, 200, 200], [100, 200, 200])).toBe('ok');
    expect(statusOf([100, 200, 400], [150, 300, 600])).toBe('regression');
  });

  test('ignores a slowdown that several rounds do not show', () => {
    expect(statusOf([100, 100, 100, 100, 100], [200, 200, 200, 100, 100])).toBe('ok');
    expect(statusOf([100, 100, 100, 100, 100], [200, 200, 200, 200, 100])).toBe('regression');
  });

  test('ignores differences too small to matter', () => {
    expect(statusOf([1, 1, 1], [2, 2, 2])).toBe('ok');
  });

  test('distinguishes a case missing in the base from one broken in the head', () => {
    const ok = {load: {time: 100}};
    const error = {load: {error: 'not a function'}};
    expect(compareRounds([{base: error, head: ok}], 0.3)[0].status).toBe('not-comparable');
    expect(compareRounds([{base: ok, head: error}], 0.3)[0].status).toBe('failed');
    expect(compareRounds([{base: error, head: error}], 0.3)[0].status).toBe('failed');
  });

  test('annotates only regressions and failures', () => {
    const results = [
      {name: 'a', status: 'ok', base: 1, head: 1, change: 0},
      {name: 'b', status: 'regression', base: 10, head: 20, change: 1},
      {name: 'c', status: 'failed', error: 'line 1\nline 2'},
      {name: 'd', status: 'not-comparable', error: 'missing'}
    ];
    const annotations = toAnnotations(results);
    expect(annotations).toHaveLength(2);
    expect(annotations[0]).toMatch(/^::warning .*"b".* 100\.0%25/);
    expect(annotations[1]).toMatch(/^::error .*line 1%0Aline 2$/);
    expect(toMarkdown(results, {base: 'abc', head: 'def', threshold: 0.3, rounds: 5})).toContain(
      'd (not comparable): missing'
    );
  });
});
