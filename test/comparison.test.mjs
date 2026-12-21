import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { models, additions } from '../eval/models.mjs';
import { checkMetrics, comparison, markdown } from '../eval/report.mjs';
import { score } from '../scoring.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  .trimEnd().split(/\r?\n/).map(JSON.parse);
const main = read('expected.jsonl');
const virtual = read('follow-up/virtual/expected.jsonl');
const gpt = models.find(m => m.key === 'gpt');
const lines = rows => rows.map(row => JSON.stringify(row)).join('\r\n') + '\r\n';
const asMap = rows => new Map(rows.map(row => [row.id, row]));
const get = (data, key = 'gpt', suite = 'main') =>
  data.suites.find(s => s.key === suite).rows.find(row => row.key === key);

// All synthetic results are confined to an isolated temporary folder.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'reschedule-comparison-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function telemetry(rows = main, model = gpt) {
  return rows.map(({ id }, i) => ({
    id, provider: 'Test provider', returnedModel: model.id, latencyMs: i + 1, costUsd: 0.00001,
    promptTokens: 12, completionTokens: 5, cachedTokens: 2, reasoningTokens: 3,
  }));
}

function save(dir, model = gpt, suite = 'main', predictions = lines(main), metrics = lines(telemetry())) {
  mkdirSync(join(dir, model.key), { recursive: true });
  const base = join(dir, model.key, suite);
  if (predictions !== null) writeFileSync(base + '.jsonl', predictions);
  if (metrics !== null) writeFileSync(base + '.metrics.jsonl', metrics);
}

test('the three Grok cohorts retain their scores, costs and separately measured latencies', t => {
  const dir = fixture(t);
  const report = comparison(dir);
  assert.equal(report.version, '1.1.0');
  assert.deepEqual(report.models, models.map(({ key, name, id }) => ({ key, name, id })));
  assert.deepEqual(report.suites.map(s => [s.key, s.count]), [
    ['main', 50], ['original', 18], ['clarified', 18],
  ]);
  const historical = report.suites.map(s => get(report, 'grok', s.key));
  assert.deepEqual(historical.map(r => [
    r.status, r.correct, r.falseChanges, r.missedChanges, r.wrongDetails, r.costUsd, r.medianLatencyMs,
  ]), [
    ['complete', 49, 0, 1, 0, 0.176456, 2789.5],
    ['complete', 15, 0, 3, 0, 0.074576, 3954.5],
    ['complete', 18, 0, 0, 0, 0.059228, 3996.5],
  ]);
  assert.deepEqual(historical.map(r => r.errors.map(e => e.id)), [
    ['nb-41'], ['vm-06', 'vm-11', 'vm-13'], [],
  ]);
  const library = historical[0].errors[0];
  assert.equal(library.type, 'missed');
  assert.equal(library.expected[0].location, 'Cedar Video Room');
  assert.deepEqual(library.actual, []);
  assert.match(library.before, /North Reading Room/);
  assert.match(library.after, /online only/);
  assert.deepEqual(get(comparison(), 'grok'), historical[0]);
});

test('an empty collection shows pending models without inferred scores or prices', t => {
  const data = comparison(fixture(t));
  for (const { key: suite, rows } of data.suites) {
    assert.equal(rows.length, 5);
    for (const { key } of additions) {
      assert.deepEqual(get(data, key, suite), {
        key, status: 'pending', correct: null, falseChanges: null, missedChanges: null,
        wrongDetails: null, medianLatencyMs: null, costUsd: null, errors: [],
      });
    }
  }
  const text = markdown(data);
  assert.equal(text.match(/\| Pending \|/g).length, 12);
  assert.equal(text.match(/^## /gm).length, 3);
  assert.ok(text.includes('| Grok 4.7 | 49/50 (98.0%) | 0 | 1 | 0 | 2789.5 ms | $0.176456 |'));
  assert.ok(text.includes('15/18 (83.3%)'));
  assert.ok(text.includes('18/18 (100.0%)'));
});

test('an alternate Grok run is labeled and does not borrow missing cohorts from history', t => {
  const dir = fixture(t);
  const grok = models.find(m => m.key === 'grok');
  save(dir, grok, 'main', lines(main), lines(telemetry(main, grok)));
  const data = comparison(dir);
  const row = get(data, 'grok');
  assert.deepEqual([row.correct, row.costUsd, row.medianLatencyMs], [50, 0.0005, 25.5]);
  assert.ok(markdown(data).includes('Grok 4.7 (rerun) | 50/50'));
  for (const suite of ['original', 'clarified']) {
    assert.equal(get(data, 'grok', suite).status, 'pending');
  }
  save(dir, grok, 'original', lines(virtual), lines(telemetry(virtual, grok)));
  assert.equal(get(comparison(dir), 'grok', 'original').correct, 18);
  assert.equal(get(comparison(dir), 'grok', 'clarified').status, 'pending');
  assert.equal(get(comparison(), 'grok').correct, 49);
  assert.equal(grok.name, 'Grok 4.7');
});

test('a lone rerun artifact cannot hide behind historical Grok results', t => {
  const grok = models.find(m => m.key === 'grok');
  for (const [predictions, metrics] of [[null, lines(telemetry(virtual, grok))], [lines(virtual), null]]) {
    const dir = fixture(t);
    save(dir, grok, 'clarified', predictions, metrics);
    assert.throws(() => comparison(dir), /grok\/clarified: need both predictions and metrics/);
  }
});

test('ID matching tolerates independent shuffles and matches all three CLI error classes', t => {
  const dir = fixture(t);
  const rows = structuredClone(main);
  rows[1].changes = rows[0].changes;
  rows[0].changes = [];
  rows[2].changes = [{ date: '2040-02-29', time: '10:15', location: 'West' }];
  const measures = telemetry();
  measures[0].returnedModel = gpt.returnedIds[0];
  save(dir, gpt, 'main', lines(rows.toReversed()), lines([...measures.slice(8), ...measures.slice(0, 8)]));
  const data = comparison(dir);
  const row = get(data);
  assert.deepEqual(row.errors.map(e => [e.id, e.type]), [
    ['nb-01', 'missed'], ['nb-02', 'false'], ['nb-03', 'wrong'],
  ]);
  for (const error of row.errors) {
    assert.deepEqual(error.actual, asMap(rows).get(error.id).changes);
    assert.deepEqual(error.expected, asMap(main).get(error.id).changes);
  }
  assert.equal(score(new Set(main.map(r => r.id)), asMap(main), asMap(rows)), [
    'Correct: 47/50', 'False changes: 1 — nb-02', 'Missed changes: 1 — nb-01',
    'Wrong details: 1 — nb-03 (date, time, location)',
  ].join('\n'));
  assert.ok(markdown(data).includes('47/50 (94.0%) | 1 | 1 | 1 | 25.5 ms | $0.000500'));
  assert.equal(get(data, 'gpt', 'original').status, 'pending');
});

test('both prompt arms remain independent for every new model, with no diagnostic in the totals', t => {
  const dir = fixture(t);
  for (const model of additions) {
    const metrics = lines(telemetry(virtual, model));
    save(dir, model, 'original', lines(virtual.map(({ id }) => ({ id, changes: [] }))), metrics);
    save(dir, model, 'clarified', lines(virtual.toReversed()), metrics);
  }
  const data = comparison(dir);
  for (const { key } of additions) {
    const original = get(data, key, 'original');
    const clarified = get(data, key, 'clarified');
    assert.equal(original.correct, 12);
    assert.equal(original.missedChanges, 6);
    assert.equal(clarified.correct, 18);
    assert.equal(clarified.errors.length, 0);
    assert.equal(clarified.costUsd, 0.00018);
    assert.equal(clarified.medianLatencyMs, 9.5);
    assert.equal(get(data, key, 'main').status, 'pending');
  }
});

test('unavailable observations suppress only their own aggregate and zeros remain valid', t => {
  const dir = fixture(t);
  for (const [field, cost, latency] of [['costUsd', null, 25.5], ['latencyMs', 0.0005, null]]) {
    const metrics = telemetry();
    metrics[17][field] = null;
    save(dir, gpt, 'main', lines(main), lines(metrics));
    const row = get(comparison(dir));
    assert.deepEqual([row.costUsd, row.medianLatencyMs], [cost, latency]);
    assert.equal(row.correct, 50);
  }
  for (const value of [null, 0]) {
    const metrics = telemetry().map(({ id, provider, returnedModel }) => ({
      id, provider, returnedModel, latencyMs: value, costUsd: value, promptTokens: null,
      completionTokens: null, reasoningTokens: null, cachedTokens: null,
    }));
    save(dir, gpt, 'main', lines(main), lines(metrics));
    assert.ok(markdown(comparison(dir)).includes(value === null ? '| 0 | 0 | 0 | — | — |' : '| 0 ms | $0.000000 |'));
  }
});

test('a missing companion file never silently downgrades a partial run to pending', t => {
  for (const [predictions, metrics] of [[null, lines(telemetry())], [lines(main), null]]) {
    const dir = fixture(t);
    save(dir, gpt, 'main', predictions, metrics);
    assert.throws(() => comparison(dir), /both predictions and metrics/);
  }
});

for (const kind of ['predictions', 'metrics']) {
  test(kind + ' reject malformed UTF-8, JSON, duplicate fields and unequal ID sets', t => {
    const dir = fixture(t);
    const valid = kind === 'metrics' ? telemetry() : main;
    for (const [bad, reason] of [
      [Buffer.from([255]), /UTF-8/], ['', /missing id/], [lines(valid) + '\n', /invalid JSON/],
      [lines(valid.slice(1)), /missing id nb-01/], [lines([...valid, valid[0]]), /duplicate id/],
      [lines(valid).replace('nb-01', 'vm-01'), /unknown/],
      [lines(valid).replace('"id":', '"i\\u0064":"extra","id":'), /duplicate field/],
      ['{"invalidSecretExample":', /invalid JSON/],
    ]) {
      save(dir, gpt, 'main', kind === 'predictions' ? bad : undefined, kind === 'metrics' ? bad : undefined);
      assert.throws(() => comparison(dir), error => reason.test(error.message) && !error.message.includes('invalidSecretExample'));
    }
  });
}

test('a malformed schedule cannot be counted as a miss or abstention', t => {
  const dir = fixture(t);
  for (const [body, problem] of [
    [lines(main).replace('"date":', '"date":"2030-01-01","date":'), /duplicate field/],
    [lines(main).replace('"time":', '"extra":0,"time":'), /exactly date/],
    [lines(main).replace('2031-04-10', '2031-02-29'), /calendar date/],
    [lines(main).replace('[]', 'null'), /changes/],
  ]) {
    save(dir, gpt, 'main', body);
    assert.throws(() => comparison(dir), problem);
  }
});

test('only expected model aliases, complete metric fields and valid measurements are accepted', t => {
  const dir = fixture(t);
  assert.equal(checkMetrics(telemetry()[0], gpt), undefined);
  assert.match(checkMetrics(null, gpt), /metric field/);
  assert.match(checkMetrics({ ...telemetry()[0], id: '' }, gpt), /invalid id/);
  for (const [patch, reason] of [
    [{ extra: 'private' }, /metric field/], [{ costUsd: undefined }, /metric field/],
    [{ returnedModel: 'other' }, /model/], [{ returnedModel: null }, /model/],
    [{ provider: null }, /provider/], [{ provider: '  ' }, /provider/],
    [{ latencyMs: -1 }, /latencyMs/], [{ costUsd: -1 }, /costUsd/], [{ costUsd: '0' }, /costUsd/],
    [{ cachedTokens: 13 }, /cachedTokens/], [{ completionTokens: 0.5 }, /completionTokens/],
    [{ promptTokens: 2 ** 53 }, /promptTokens/], [{ reasoningTokens: 6 }, /reasoningTokens/],
  ]) {
    const metrics = telemetry();
    Object.assign(metrics[5], patch);
    save(dir, gpt, 'main', lines(main), lines(metrics));
    assert.throws(() => comparison(dir), reason);
  }
});
