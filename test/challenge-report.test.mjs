import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { models } from '../challenge/models.mjs';
import { markdown, report, scoreFile } from '../challenge/report.mjs';

const root = join(import.meta.dirname, '..');
const read = name => readFileSync(join(root, 'challenge', name), 'utf8');
const answers = read('expected.jsonl').trimEnd().split(/\r?\n/).map(JSON.parse);
const lines = rows => rows.map(row => JSON.stringify(row)).join('\r\n') + '\r\n';
const moved = answers.filter(row => row.changes.length);
const unchanged = answers.filter(row => !row.changes.length);
const [model] = models;
const save = (dir, data, key = model.key) => writeFileSync(join(dir, key + '.jsonl'), data);

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'challenge-replay-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Synthetic first responses are confined to isolated test folders.
function attempts(m = model) {
  return ['original', 'guided'].flatMap(prompt => answers.map(({ id, changes }, i) => ({
    id, prompt, changes, status: 'accepted', provider: 'Test route',
    returnedModel: i % 2 ? m.id : m.returnedIds[0], costUsd: 0.00001234,
    latencyMs: i + 1, promptTokens: 8, completionTokens: 4, cachedTokens: 3, reasoningTokens: null,
  })));
}

test('paired replay joins shuffled rows by prompt and ID and preserves pricing and median latency', t => {
  const dir = temporary(t);
  save(dir, lines(attempts().toReversed()));
  const data = report(dir);
  assert.equal(data.version, '1.2.0');
  assert.equal(data.cases.length, 48);
  assert.equal(data.prompts.guided, read('guided.txt').trim());
  assert.equal(data.prompts.original, readFileSync(join(root, 'protocol/prompt.txt'), 'utf8').trim());
  assert.deepEqual(data.models.map(m => m.key), [model.key]);
  const [row] = data.models;
  assert.equal(row.paired.bothCorrect.length, 48);
  for (const s of [row.original, row.guided]) {
    assert.equal(s.correct, 48);
    assert.equal(s.medianLatencyMs, 24.5);
    assert.equal(Math.round(s.costUsd * 1e12), 48 * 12340000);
    assert.deepEqual(s.results.map(r => r.id), data.cases.map(c => c.id));
  }
  assert.equal(row.categories.length, 6);
  assert.ok(row.categories.every(c => c.count === 8 && c.original === 8 && c.guided === 8));
  assert.match(markdown(data), /48\/48 \(100\.0%\).*24.5 ms \| \$0.000592/);
});

test('paired improvements, regressions, wrong fields and unusable outcomes do not cancel each other', t => {
  const dir = temporary(t);
  const rows = attempts();
  const edit = (prompt, { id }, patch) => Object.assign(rows.find(r => r.prompt === prompt && r.id === id), patch);
  edit('original', moved[0], { changes: [] });
  edit('guided', unchanged[0], { changes: moved[0].changes });
  for (const prompt of ['original', 'guided']) {
    const original = moved[1].changes[0];
    edit(prompt, moved[1], { changes: [{ ...original, date: '2204-02-29', location: 'Other Hall' }] });
  }
  for (const [i, status] of ['refusal', 'invalid', 'truncated'].entries()) {
    edit('guided', unchanged[i + 1], { changes: null, status });
  }
  save(dir, lines(rows));
  const [row] = report(dir).models;
  const { original, guided, paired } = row;
  assert.equal(original.correct, 46);
  assert.equal(guided.correct, 43);
  assert.equal(original.missedChanges, 1);
  assert.equal(guided.falseChanges, 1);
  assert.equal(guided.wrongDetails, 1);
  assert.equal(guided.invalid, 3);
  assert.equal(guided.costUsd, original.costUsd);
  assert.deepEqual(guided.results.find(r => r.type === 'wrong').fields, ['date', 'location']);
  assert.deepEqual(paired.improved, [moved[0].id]);
  assert.deepEqual(paired.bothIncorrect, [moved[1].id]);
  assert.equal(paired.bothCorrect.length, 42);
  assert.deepEqual(paired.regressed, unchanged.slice(0, 4).map(r => r.id).sort());
  assert.equal(row.categories.reduce((n, c) => n + c.guided, 0), guided.correct);
});

test('replay rejects incomplete, extra, duplicated and corrupted attempts without printing input', t => {
  const dir = temporary(t);
  assert.throws(() => report(dir), /No model results/);
  const rows = attempts();
  const valid = lines(rows);
  for (const [data, match] of [
    [lines(rows.slice(1)), /missing id/], [lines(rows.slice(48)), /missing id/],
    [lines([...rows, rows[0]]), /duplicate id/], [valid + '\n', /invalid JSON/],
    [valid.replace('"id":', '"i\\u0064":"hiddenExample","id":'), /duplicate field/],
    [valid.replace('hard-01', 'hiddenExample'), /unknown/],
    [valid.replace('original', 'hiddenExample'), /unknown prompt/],
    [Buffer.from([0xff]), /UTF-8/], ['{"hiddenExample":', /invalid JSON/],
  ]) {
    save(dir, data);
    assert.throws(() => report(dir), e => match.test(e.message) && !e.message.includes('hiddenExample'));
  }
  save(dir, valid);
  save(dir, valid, 'other');
  assert.throws(() => report(dir), /Unexpected file/);
});

test('token and target sensitivity exclude whole pairs without mutating the primary score', t => {
  const dir = temporary(t);
  const rows = attempts();
  Object.assign(rows.find(r => r.id === 'hard-06' && r.prompt === 'guided'),
    { changes: [], provider: 'Other', completionTokens: 2050 });
  rows.find(r => r.id === 'hard-06' && r.prompt === 'original').completionTokens = 3000;
  rows.find(r => r.id === 'hard-03' && r.prompt === 'original').completionTokens = 2048;
  save(dir, lines(rows));
  const data = report(dir);
  assert.match(markdown(data), /46 → 46 \| 1 \| 2 \| 47\/47 → 47\/47/);
  assert.deepEqual(data.models[0].paired.regressed, ['hard-06']);
  assert.equal(data.models[0].guided.correct, 47);
});

test('accepted predictions require a valid schedule array and non-answers require an explicit status and null', t => {
  const dir = temporary(t);
  const [first, ...rest] = attempts();
  for (const patch of [
    { changes: null }, { changes: [{ ...moved[0].changes[0], date: '2031-02-29' }] },
    { status: 'invalid', changes: [] }, { status: 'missing', changes: null },
    { status: 'refusal', changes: undefined }, { status: 'truncated', changes: moved[0].changes },
    { extra: true }, { provider: 'Bearer unknown' }, { returnedModel: 'another/model' },
    { promptTokens: 1 }, { reasoningTokens: 5 }, { cachedTokens: -1 },
    { latencyMs: null }, { costUsd: null }, { latencyMs: -1 }, { costUsd: '0' },
  ]) {
    save(dir, lines([{ ...first, ...patch }, ...rest]));
    assert.throws(() => report(dir), /line 1/);
  }
});

test('standalone scoring accepts shuffles and explicit abstentions but rejects malformed records', t => {
  const path = join(temporary(t), 'predictions.jsonl');
  writeFileSync(path, lines(answers.toReversed()));
  assert.match(scoreFile(path), /^Correct: 48\/48/);
  writeFileSync(path, lines(answers.map(({ id }) => ({ id, changes: [] }))));
  assert.match(scoreFile(path), /^Correct: 24\/48\nFalse changes: 0\nMissed changes: 24/);
  for (const rows of [answers.slice(1), [...answers, answers[0]], [{ ...answers[0], changes: null }, ...answers.slice(1)]]) {
    writeFileSync(path, lines(rows));
    assert.throws(() => scoreFile(path));
  }
});

test('a clean CLI checkout supports pending studies, external replay, safe HTML and independent scoring', t => {
  const dir = temporary(t);
  for (const file of ['challenge.mjs', 'scoring.mjs', 'protocol', 'eval', 'follow-up/clarified.txt', 'challenge']) {
    cpSync(join(root, file), join(dir, file), { recursive: true, filter: src => src !== join(root, 'challenge/results') });
  }
  const run = (...args) => spawnSync(process.execPath, ['challenge.mjs', ...args], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, OPENROUTER_API_KEY: '' },
  });
  assert.match(run().stdout, /Awaiting completed/);
  assert.deepEqual(JSON.parse(run('--json').stdout).models, []);
  assert.equal(run('--help').status, 0);
  assert.match(run('--score', 'challenge/expected.jsonl').stdout, /^Correct: 48\/48/);
  const folder = join(dir, 'runs');
  mkdirSync(folder);
  save(folder, lines(attempts()));
  assert.deepEqual(JSON.parse(run('--json', '--from', folder).stdout), report(folder));
  assert.equal(run('--from', folder).stdout, markdown(report(folder)));
  const html = join(dir, 'local/challenge.html');
  for (let i = 0; i < 2; i++) {
    const result = run('--from', folder, '--html');
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(html, 'utf8'), /^<!doctype html>/);
  }
  writeFileSync(html, 'unrelated');
  assert.equal(run('--html').status, 1);
  assert.equal(readFileSync(html, 'utf8'), 'unrelated');
  for (const args of [['--from'], ['--score', 'hiddenExample'], ['--from', 'hiddenExample'],
    ['--score', '--json'], ['--json', '--html'], ['--html', '--html'], ['hiddenExample']]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /hiddenExample/);
  }
});
