import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkPrediction, decision, repeatedField } from '../scoring.mjs';
import { models } from './models.mjs';
import { plan } from './protocol.mjs';

const root = resolve(import.meta.dirname, '..');
const evaluations = join(root, 'evaluations');
const suites = [
  { key: 'main', title: 'Main set', count: 50 },
  { key: 'original', title: 'Virtual · original', count: 18 },
  { key: 'clarified', title: 'Virtual · clarified', count: 18 },
];

function read(path, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  } catch {
    throw new Error('Cannot read ' + label + ' as UTF-8');
  }
}

// Avoid including raw JSON or untrusted values in diagnostics.
function records(path, label, ids, check) {
  const lines = read(path, label).split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const rows = new Map();
  for (const [i, line] of lines.entries()) {
    const where = label + ', line ' + (i + 1) + ': ';
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(where + 'invalid JSON');
    }
    if (repeatedField(line)) throw new Error(where + 'duplicate field');
    if (!ids.has(row?.id)) throw new Error(where + 'unknown or missing id');
    if (rows.has(row.id)) throw new Error(where + 'duplicate id');
    const problem = check(row);
    if (problem) throw new Error(where + problem);
    rows.set(row.id, row);
  }
  for (const id of ids) {
    if (!rows.has(id)) throw new Error(label + ': missing id ' + id);
  }
  return rows;
}

const tokenFields = ['promptTokens', 'completionTokens', 'reasoningTokens', 'cachedTokens'];
const fields = ['id', 'provider', 'returnedModel', 'latencyMs', 'costUsd', ...tokenFields];
const nonnegative = n => Number.isFinite(n) && n >= 0;

export function checkMetrics(row, model) {
  if (!row || typeof row !== 'object' || Object.keys(row).length !== fields.length ||
      fields.some(f => !Object.hasOwn(row, f))) {
    return 'missing or unexpected metric field';
  }
  if (typeof row.id !== 'string' || !row.id.trim()) return 'invalid id';
  if (typeof row.provider !== 'string' || !row.provider.trim() ||
      !/^[A-Za-z0-9][A-Za-z0-9 .()+_-]{0,59}$/.test(row.provider)) return 'invalid provider';
  if (typeof row.returnedModel !== 'string' ||
      !(row.returnedModel === model.id || model.returnedIds.includes(row.returnedModel))) {
    return 'unexpected returned model';
  }
  for (const f of ['latencyMs', 'costUsd']) {
    if (row[f] !== null && !nonnegative(row[f])) return 'invalid ' + f;
  }
  for (const f of tokenFields) {
    if (row[f] !== null && !(Number.isSafeInteger(row[f]) && row[f] >= 0)) return 'invalid ' + f;
  }
  if (row.promptTokens !== null && row.cachedTokens > row.promptTokens) return 'invalid cachedTokens';
  if (row.completionTokens !== null && row.reasoningTokens > row.completionTokens) return 'invalid reasoningTokens';
}

// Compensated summation keeps small per-call charges from accumulating
// round-off error. Only the displayed dollar amount is rounded to six places.
function totalCost(metrics) {
  let sum = 0, correction = 0;
  for (const { costUsd } of metrics) {
    if (costUsd === null) return null;
    const term = costUsd - correction;
    const next = sum + term;
    correction = (next - sum) - term;
    sum = next;
  }
  if (!Number.isFinite(sum)) throw new Error('Invalid total cost');
  return sum;
}

function aggregate(metrics) {
  const times = metrics.map(row => row.latencyMs);
  // Missing telemetry suppresses only the affected metric. A partial bill or
  // a median over a smaller sample would misrepresent the run.
  times.sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  return {
    costUsd: totalCost(metrics),
    medianLatencyMs: times.includes(null) ? null : times.length % 2 ? times[mid]
      : times[mid - 1] / 2 + times[mid] / 2,
  };
}

function history() {
  const text = read(join(evaluations, 'historical.json'), 'historical metrics');
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new Error('Invalid historical metrics');
  }
  // This fixed, numeric-only schema has four keys per suite. Checking the
  // separator count as well as the fields catches duplicate JSON keys.
  if (!saved || Object.keys(saved).length !== suites.length ||
      text.split(':').length - 1 !== suites.length * 4) throw new Error('Invalid historical metrics');
  for (const { key, count } of suites) {
    const row = saved[key];
    if (row?.requests !== count || Object.keys(row).length !== 3 ||
        ![row.costUsd, row.medianLatencyMs].every(n => n === null || nonnegative(n))) {
      throw new Error('Invalid historical metrics for ' + key);
    }
  }
  return saved;
}

function filesFor(dir, key, suite) {
  const base = join(dir, key, suite);
  return [base + '.jsonl', base + '.metrics.jsonl'];
}

function run(dir, model, suite, ids, historical) {
  const label = model.key + '/' + suite;
  if (model.key === 'grok' && historical) {
    // The Grok studies predate per-request public metrics.
    const path = suite === 'main' ? join(evaluations, 'grok-4.7', 'predictions.jsonl')
      : join(root, 'follow-up', 'grok-4.7', suite + '.jsonl');
    const { costUsd, medianLatencyMs } = historical[suite];
    return { predictions: records(path, label, ids, checkPrediction), costUsd, medianLatencyMs };
  }

  const [path, metricsPath] = filesFor(dir, model.key, suite);
  const found = [path, metricsPath].map(file => statSync(file, { throwIfNoEntry: false }));
  if (!found.some(Boolean)) return null;
  if (!found.every(s => s?.isFile())) throw new Error(label + ': need both predictions and metrics');
  const predictions = records(path, label + ' predictions', ids, checkPrediction);
  const metrics = records(metricsPath, label + ' metrics', ids, row => checkMetrics(row, model));
  return { predictions, ...aggregate([...ids].map(id => metrics.get(id))) };
}

function rowFor(key, result, notices, answers) {
  if (!result) return {
    key, status: 'pending', correct: null, falseChanges: null, missedChanges: null,
    wrongDetails: null, medianLatencyMs: null, costUsd: null, errors: [],
  };
  const { predictions, costUsd, medianLatencyMs } = result;
  const errors = [];
  const counts = { correct: 0, false: 0, missed: 0, wrong: 0 };
  for (const { id, before, after } of notices) {
    const expected = answers.get(id).changes;
    const actual = predictions.get(id).changes;
    const { type } = decision(expected, actual);
    counts[type]++;
    if (type !== 'correct') errors.push({ id, type, before, after, expected, actual });
  }
  return {
    key, status: 'complete', correct: counts.correct, falseChanges: counts.false,
    missedChanges: counts.missed, wrongDetails: counts.wrong, medianLatencyMs, costUsd, errors,
  };
}

export function comparison(dir = evaluations) {
  const inputs = plan();
  // Use the archive unless a separate collection has its own Grok files.
  // Never complete a partial rerun with historical predictions or costs.
  const rerun = resolve(dir) !== evaluations && suites.some(({ key }) =>
    filesFor(dir, 'grok', key).some(file => statSync(file, { throwIfNoEntry: false })));
  const historical = rerun ? null : history();
  return {
    version: '1.1.0',
    models: models.map(({ key, name, id }) => ({
      key, name: rerun && key === 'grok' ? name + ' (rerun)' : name, id,
    })),
    suites: suites.map(({ key, title, count }) => {
      const notices = inputs.filter(item => item.suite === key);
      const ids = new Set(notices.map(n => n.id));
      if (ids.size !== count || notices.length !== count) throw new Error('Invalid study inputs');
      const path = key === 'main' ? 'expected.jsonl' : 'follow-up/virtual/expected.jsonl';
      const answers = records(join(root, path), 'expected answers', ids, checkPrediction);
      const runs = models.map(model => [model.key, run(dir, model, key, ids, historical)]);
      const rows = runs.map(([model, result]) => rowFor(model, result, notices, answers));
      const complete = runs.filter(([, result]) => result);
      const cases = notices.map(({ id, before, after }) => ({
        id, before, after, expected: answers.get(id).changes,
        actual: Object.fromEntries(complete.map(([model, result]) => [model, result.predictions.get(id).changes])),
      }));
      return { key, title, count, rows, cases };
    }),
  };
}

export function markdown(data) {
  const names = new Map(data.models.map(m => [m.key, m.name]));
  const lines = ['# RescheduleBench v' + data.version, ''];
  for (const { title, count, rows } of data.suites) {
    lines.push('## ' + title + ' · ' + count + ' cases', '',
      '| Model | Accuracy | False changes | Missed changes | Wrong details | Median latency | Cost (USD) |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const row of rows) {
      const { key, status, correct, falseChanges, missedChanges, wrongDetails, medianLatencyMs, costUsd } = row;
      const cells = status === 'complete' ? [
        correct + '/' + count + ' (' + (100 * correct / count).toFixed(1) + '%)',
        falseChanges, missedChanges, wrongDetails,
        medianLatencyMs === null ? '—' : medianLatencyMs + ' ms',
        costUsd === null ? '—' : '$' + costUsd.toFixed(6),
      ] : ['Pending', '—', '—', '—', '—', '—'];
      lines.push('| ' + [names.get(key), ...cells].join(' | ') + ' |');
    }
    lines.push('');
  }
  lines.push('Latency is per request. Cost covers the complete row. A dash marks an unavailable value.');
  return lines.join('\n') + '\n';
}
