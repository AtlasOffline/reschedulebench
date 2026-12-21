import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { comparison } from '../eval/report.mjs';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');
const lines = path => read(path).trimEnd().split(/\r?\n/).map(JSON.parse);
const suites = ['main', 'original', 'clarified'];
const providers = {
  claude: ['Anthropic', 'Azure', 'Google'],
  gemini: ['Google', 'Google AI Studio'],
  gpt: ['OpenAI'],
  qwen: ['Alibaba'],
};
const additions = Object.keys(providers);
const archived = suite => suite === 'main' ? 'evaluations/grok-4.7/predictions.jsonl'
  : 'follow-up/grok-4.7/' + suite + '.jsonl';
const dataset = suite => suite === 'main' ? '' : 'follow-up/virtual/';
const pathFor = (key, suite) => 'evaluations/' + key + '/' + suite;

function indexed(rows, ids) {
  const map = new Map(rows.map(row => [row.id, row]));
  assert.equal(rows.length, ids.length);
  assert.ok(ids.every(id => map.has(id)), 'expected one record per notice');
  return map;
}

test('all 15 release rows reproduce the recorded outcomes by ID without the scorer', () => {
  const report = comparison();
  assert.deepEqual(report.suites.map(s => s.key), suites);
  const misses = {
    'grok/main': ['nb-41'],
    'grok/original': ['vm-06', 'vm-11', 'vm-13'],
    'gemini/original': ['vm-06'],
    'gpt/original': ['vm-06'],
    'qwen/original': ['vm-06'],
  };
  for (const { key: suite, rows, count } of report.suites) {
    assert.deepEqual(rows.map(row => row.key).sort(), [...additions, 'grok'].sort());
    const notices = lines(dataset(suite) + 'notices.jsonl');
    const ids = notices.map(n => n.id);
    assert.equal(count, suite === 'main' ? 50 : 18);
    assert.equal(new Set(ids).size, count);
    const answers = indexed(lines(dataset(suite) + 'expected.jsonl'), ids);
    for (const row of rows) {
      const key = row.key;
      const path = key === 'grok' ? archived(suite) : pathFor(key, suite) + '.jsonl';
      const predictions = indexed(lines(path), ids);
      const errors = [];
      for (const notice of notices) {
        const { id } = notice;
        const expected = answers.get(id).changes;
        const actual = predictions.get(id).changes;
        if (isDeepStrictEqual(expected, actual)) continue;
        const type = !actual.length ? 'missed' : !expected.length ? 'false' : 'wrong';
        errors.push({ ...notice, expected, actual, type });
      }
      assert.equal(row.status, 'complete');
      assert.deepEqual(errors.map(e => e.id), misses[key + '/' + suite] ?? []);
      assert.ok(errors.every(e => e.type === 'missed'));
      assert.deepEqual(row.errors, errors);
      assert.deepEqual([row.correct, row.falseChanges, row.missedChanges, row.wrongDetails],
        [count - errors.length, 0, errors.length, 0]);
    }
  }
});

test('per-request timing and charges reconcile to 344 new calls and $0.59179379', () => {
  const report = comparison();
  const history = JSON.parse(read('evaluations/historical.json'));
  const calls = [];
  const subtotals = {};
  for (const key of [...additions, 'grok']) {
    let subtotal = 0;
    for (const { key: suite, count, rows } of report.suites) {
      const { costUsd, medianLatencyMs } = rows.find(row => row.key === key);
      if (key === 'grok') {
        assert.deepEqual(history[suite], { requests: count, costUsd, medianLatencyMs });
        continue;
      }
      const metrics = lines(pathFor(key, suite) + '.metrics.jsonl');
      assert.equal(metrics.length, count);
      calls.push(...metrics);
      const times = metrics.map(m => m.latencyMs).sort((a, b) => a - b);
      assert.equal(medianLatencyMs, (times[count / 2 - 1] + times[count / 2]) / 2);
      // Sum integer nanodollars so rounding the displayed rows never affects the bill.
      const total = metrics.reduce((sum, m) => sum + Math.round(m.costUsd * 1e9), 0);
      assert.equal(Math.round(costUsd * 1e9), total);
      subtotal += total;
    }
    if (key !== 'grok') subtotals[key] = subtotal;
  }
  assert.deepEqual(subtotals, { claude: 189782000, gemini: 250897500, gpt: 87504000, qwen: 63610290 });
  assert.equal(calls.length, 344);
  assert.equal(Object.values(subtotals).reduce((sum, n) => sum + n, 0) / 1e9, 0.59179379);
  // Detect changes to individual measurements even if medians and sums stay fixed.
  assert.equal(hash('sha256', JSON.stringify(calls)),
    'f398f568cb07625bc2d0ad2b5a9f04805a586d089e6b1c67ec273fe92d1d0e93');
});

test('release evidence contains only known report fields, providers and fictional schedules', () => {
  const report = comparison();
  const files = suites.flatMap(s => [s + '.jsonl', s + '.metrics.jsonl']).sort();
  const secret = /\b(?:sk-|gh[pousr]_|github_pat_|bearer\b|authorization\b|gen-\d+|api[_-]?key\b)/i;
  for (const { key, id: model } of report.models) {
    if (key !== 'grok') assert.ok(isDeepStrictEqual(readdirSync(file('evaluations/' + key)).sort(), files));
    for (const suite of suites) {
      const answers = lines(dataset(suite) + 'expected.jsonl');
      const ids = answers.map(a => a.id);
      const path = key === 'grok' ? archived(suite) : pathFor(key, suite) + '.jsonl';
      assert.ok(!secret.test(read(path)), 'unexpected sensitive data in ' + path);
      const predictions = indexed(lines(path), ids);
      for (const answer of answers) {
        const row = predictions.get(answer.id);
        assert.ok(isDeepStrictEqual(row, answer) || isDeepStrictEqual(row, { id: answer.id, changes: [] }),
          'unexpected free text or extra fields in ' + path);
      }
      if (key === 'grok') continue;
      const metrics = pathFor(key, suite) + '.metrics.jsonl';
      assert.ok(!secret.test(read(metrics)), 'unexpected sensitive data in ' + metrics);
      for (const row of indexed(lines(metrics), ids).values()) {
        const { id, provider, returnedModel, costUsd, ...counts } = row;
        assert.ok(providers[key].includes(provider) && returnedModel === model, 'unexpected routing label');
        assert.ok(costUsd > 0 && Math.round(costUsd * 1e9) / 1e9 === costUsd);
        assert.ok(isDeepStrictEqual(Object.keys(counts).sort(),
          ['cachedTokens', 'completionTokens', 'latencyMs', 'promptTokens', 'reasoningTokens']));
        assert.ok(Object.values(counts).every(n => Number.isSafeInteger(n) && n >= 0));
      }
    }
  }
});
