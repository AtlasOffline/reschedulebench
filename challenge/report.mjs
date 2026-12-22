import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkNotice, checkPrediction, decision, repeatedField, score } from '../scoring.mjs';
import { providerLabel } from '../eval/protocol.mjs';
import { checkMetrics } from '../eval/report.mjs';
import { models } from './models.mjs';

const root = import.meta.dirname;
const ids = new Set(Array.from({ length: 48 }, (_, i) => 'hard-' + String(i + 1).padStart(2, '0')));
const prompts = ['original', 'guided'];
const attempts = new Set(prompts.flatMap(p => Array.from(ids, id => p + '/' + id)));
const text = value => typeof value === 'string' && value.trim().length > 0;

function read(path, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  } catch {
    throw new Error('Cannot read ' + label + ' as UTF-8');
  }
}

// Diagnostics never echo a filename, a prediction, or an unrecognized ID.
function records(path, label, check, keys = ids, keyFor = row => row.id) {
  const lines = read(path, label).split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const records = new Map();
  for (const [index, line] of lines.entries()) {
    const where = label + ', line ' + (index + 1) + ': ';
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(where + 'invalid JSON');
    }
    if (repeatedField(line)) throw new Error(where + 'duplicate field');
    if (!ids.has(row?.id)) throw new Error(where + 'unknown or missing id');
    const problem = check(row);
    if (problem) throw new Error(where + problem);
    const key = keyFor(row);
    if (!keys.has(key)) throw new Error(where + 'unknown key');
    if (records.has(key)) throw new Error(where + 'duplicate id ' + key);
    records.set(key, row);
  }
  for (const key of keys) {
    if (!records.has(key)) throw new Error(label + ': missing id ' + key);
  }
  return records;
}

function answers() {
  return records(join(root, 'expected.jsonl'), 'expected answers', checkPrediction);
}

export function scoreFile(path) {
  return score(ids, answers(), records(path, 'predictions', checkPrediction));
}

function cases() {
  const notices = records(join(root, 'notices.jsonl'), 'notices', checkNotice);
  const expected = answers();
  const notes = records(join(root, 'notes.jsonl'), 'decision notes', row => {
    if (Object.keys(row).length !== 3 || !text(row.category) || !text(row.reason)) return 'invalid note';
  });
  return Array.from(ids, id => ({
    ...notices.get(id), expected: expected.get(id).changes, ...notes.get(id),
  }));
}

function checkAttempt({ prompt, status, changes, ...metrics }, model) {
  if (!prompts.includes(prompt)) return 'unknown prompt';
  const problem = checkMetrics(metrics, model);
  if (problem) return problem;
  if (!Number.isSafeInteger(metrics.latencyMs) || metrics.costUsd === null) return 'missing or invalid timing or cost';
  if (providerLabel(metrics.provider) !== metrics.provider) return 'invalid provider';
  if (status === 'accepted') return checkPrediction({ id: metrics.id, changes });
  if (!['invalid', 'truncated', 'refusal'].includes(status) || changes !== null) return 'invalid outcome';
}

function summary(cases, rows, prompt) {
  const counts = { correct: 0, false: 0, missed: 0, wrong: 0, invalid: 0 };
  const results = cases.map(({ id, expected }) => {
    const { status, changes, latencyMs, costUsd } = rows.get(prompt + '/' + id);
    // Non-answers count against accuracy, even when the correct decision was [].
    const { type, fields = [] } = status === 'accepted' ? decision(expected, changes) : { type: 'invalid' };
    counts[type]++;
    return { id, status, changes, type, fields, latencyMs, costUsd };
  });
  const times = results.map(r => r.latencyMs).sort((a, b) => a - b);
  const mid = times.length / 2;
  // Compensate for floating-point rounding before formatting the full row.
  let costUsd = 0, correction = 0;
  for (const result of results) {
    const amount = result.costUsd - correction;
    const sum = costUsd + amount;
    correction = (sum - costUsd) - amount;
    costUsd = sum;
  }
  if (!Number.isFinite(costUsd)) throw new Error('Invalid total cost');
  return {
    correct: counts.correct, falseChanges: counts.false, missedChanges: counts.missed,
    wrongDetails: counts.wrong, invalid: counts.invalid, costUsd,
    medianLatencyMs: times[mid - 1] / 2 + times[mid] / 2, results,
  };
}

function compare(model, cases, path) {
  const { key, id, name } = model;
  const rows = records(path, key, row => checkAttempt(row, model), attempts, r => r.prompt + '/' + r.id);
  const original = summary(cases, rows, 'original');
  const guided = summary(cases, rows, 'guided');
  const paired = { improved: [], regressed: [], bothCorrect: [], bothIncorrect: [] };
  const topics = new Map();
  for (const [i, { id, category }] of cases.entries()) {
    const a = original.results[i].type === 'correct';
    const b = guided.results[i].type === 'correct';
    const outcome = a ? (b ? 'bothCorrect' : 'regressed') : (b ? 'improved' : 'bothIncorrect');
    paired[outcome].push(id);
    if (!topics.has(category)) topics.set(category, { category, count: 0, original: 0, guided: 0 });
    const topic = topics.get(category);
    topic.count++;
    if (a) topic.original++;
    if (b) topic.guided++;
  }
  return { key, id, name, original, guided, paired, categories: [...topics.values()] };
}

export function report(folder) {
  const dir = folder ?? join(root, 'results');
  const inputs = cases();
  let files = [];
  try {
    files = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (folder !== undefined || error.code !== 'ENOENT') throw new Error('Cannot read results directory');
  }
  if (folder !== undefined && !files.length) throw new Error('No model results found');
  const paths = new Map();
  for (const file of files) {
    const model = models.find(m => file.name === m.key + '.jsonl');
    if (!model || !file.isFile()) throw new Error('Unexpected file in results directory');
    paths.set(model.key, join(dir, file.name));
  }
  return {
    version: '1.2.0',
    cases: inputs,
    prompts: {
      original: read(join(root, '..', 'protocol', 'prompt.txt'), 'original prompt').trim(),
      guided: read(join(root, 'guided.txt'), 'guided prompt').trim(),
    },
    models: models.filter(m => paths.has(m.key)).map(m => compare(m, inputs, paths.get(m.key))),
  };
}

export function markdown({ version, cases, models }) {
  const n = cases.length;
  const lines = ['# RescheduleBench v' + version + ' · Municipal challenge', ''];
  if (!models.length) return lines.join('\n') + '\nAwaiting completed model runs.\n';
  lines.push(
    '| Model | Prompt | Exact | False moves | Misses | Wrong details | Invalid | Median | Cost (USD) |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  );
  for (const model of models) {
    for (const prompt of prompts) {
      const s = model[prompt];
      const exact = s.correct + '/' + n + ' (' + (100 * s.correct / n).toFixed(1) + '%)';
      lines.push('| ' + [model.name, prompt, exact, s.falseChanges, s.missedChanges,
        s.wrongDetails, s.invalid, s.medianLatencyMs + ' ms', '$' + s.costUsd.toFixed(6)].join(' | ') + ' |');
    }
  }
  lines.push('', 'Median latency per request. Cost covers all ' + n + ' attempts in each row, including invalid outputs.',
    '', '## Paired outcomes · Original → Guided', '');
  const list = ids => ids.length ? ids.join(', ') : 'none';
  for (const { name, paired } of models) {
    lines.push('- **' + name + '** · Improved ' + list(paired.improved) + ' · Regressed ' + list(paired.regressed));
  }
  lines.push('', '## Correct by category · Original → Guided', '',
    '| Category | Cases | ' + models.map(m => m.name).join(' | ') + ' |',
    '| --- | ---: |' + ' ---: |'.repeat(models.length));
  for (const [i, { category, count }] of models[0].categories.entries()) {
    const cells = models.map(({ categories }) => categories[i].original + ' → ' + categories[i].guided);
    lines.push('| ' + [category, count, ...cells].join(' | ') + ' |');
  }
  return lines.join('\n') + '\n';
}
