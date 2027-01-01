// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** Ignore slowdowns smaller than this, however large they are in percent. */
const MIN_SLOWDOWN_MS = 2;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Compare the timings of two revisions.
 *
 * Each round ran both revisions back to back, so they are compared within a round:
 * a machine that slows down halfway affects both sides of the later rounds. A case
 * is a regression when the median slowdown passes the threshold and at most one
 * round disagrees, so that a single noisy round cannot cause a warning.
 *
 * @param {Array<{base: object, head: object}>} rounds case name -> `{time}` or `{error}`
 * @param {number} threshold slowdown to report, e.g. 0.3 for 30%
 */
function compareRounds(rounds, threshold) {
  return Object.keys(rounds[0].head).map(name => {
    const pairs = rounds.map(({base, head}) => ({base: base[name], head: head[name]}));
    const headError = pairs.find(({head}) => head.error)?.head.error;
    if (headError) {
      return {name, status: 'failed', error: headError};
    }
    const baseError = pairs.find(({base}) => base.error)?.base.error;
    if (baseError) {
      return {name, status: 'not-comparable', error: baseError};
    }

    const base = median(pairs.map(pair => pair.base.time));
    const head = median(pairs.map(pair => pair.head.time));
    const changes = pairs.map(pair => pair.head.time / pair.base.time - 1);
    const change = median(changes);
    const slowRounds = changes.filter(value => value > threshold / 2).length;
    const isRegression =
      change > threshold &&
      head - base > MIN_SLOWDOWN_MS &&
      slowRounds >= Math.max(1, rounds.length - 1);
    return {name, status: isRegression ? 'regression' : 'ok', base, head, change};
  });
}

function formatChange(change) {
  return `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`;
}

const STATUS_LABELS = {
  ok: '',
  regression: '⚠️ slower',
  failed: '❌ failed',
  'not-comparable': 'not comparable'
};

function toMarkdown(results, {base, head, threshold, rounds}) {
  const rows = results.map(({name, status, error, ...result}) =>
    error
      ? `| ${name} | – | – | – | ${STATUS_LABELS[status]} |`
      : `| ${name} | ${result.base.toFixed(1)} ms | ${result.head.toFixed(1)} ms | ${formatChange(
          result.change
        )} | ${STATUS_LABELS[status]} |`
  );
  const errors = results
    .filter(({error}) => error)
    .map(({name, status, error}) => `- ${name} (${STATUS_LABELS[status]}): ${error}`);
  return [
    '## Data pipeline benchmark',
    '',
    `Base \`${base}\`, head \`${head}\`. Median of ${rounds} rounds; a case is flagged when it is ` +
      `more than ${Math.round(threshold * 100)}% slower.`,
    '',
    '| Case | Base | Head | Change | |',
    '| --- | ---: | ---: | ---: | --- |',
    ...rows,
    ...(errors.length ? ['', ...errors] : []),
    ''
  ].join('\n');
}

/** GitHub Actions annotations, shown on the pull request without failing the job. */
function toAnnotations(results) {
  const escape = text => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return results.flatMap(({name, status, base, head, change, error}) => {
    if (status === 'regression') {
      const times = `${base.toFixed(1)} ms -> ${head.toFixed(1)} ms`;
      const message = `"${name}" is ${(change * 100).toFixed(1)}% slower (${times})`;
      return [`::warning title=Data pipeline slowdown::${escape(message)}`];
    }
    if (status === 'failed') {
      return [`::error title=Data pipeline benchmark::${escape(`"${name}" failed: ${error}`)}`];
    }
    return [];
  });
}

module.exports = {median, compareRounds, toMarkdown, toAnnotations};
