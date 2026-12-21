import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const temp = mkdtempSync(join(tmpdir(), 'notice-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const correct = join(root, 'examples', 'predictions.jsonl');
const rows = readFileSync(correct, 'utf8').trimEnd().split(/\r?\n/).map(JSON.parse);
const encode = records => records.map(row => JSON.stringify(row)).join('\r\n');

function run(...args) {
  const result = spawnSync(process.execPath, [join(root, 'score.mjs'), ...args], {
    cwd: temp, encoding: 'utf8',
  });
  assert.ifError(result.error);
  return result;
}

function submit(body) {
  writeFileSync(join(temp, 'submission.jsonl'), body);
  return run('submission.jsonl');
}

const perfect = 'Correct: 50/50\nFalse changes: 0\nMissed changes: 0\nWrong details: 0\n';

test('50 synthetic inputs have no answers attached', () => {
  const pairs = readFileSync(join(root, 'notices.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(new Set(pairs.map(row => row.id)).size, 50);
  for (const pair of pairs) {
    assert.deepEqual(Object.keys(pair).sort(), ['after', 'before', 'id']);
    assert.ok(pair.before && pair.after && pair.before !== pair.after);
  }
});

test('correct synthetic example and reordered records both score perfectly', () => {
  for (const result of [run(correct), submit(encode(rows.toReversed()))]) {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, perfect);
    assert.equal(result.stderr, '');
  }
});

test('flawed synthetic example moves a tentative meeting', () => {
  const result = run(join(root, 'examples', 'flawed.jsonl'));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'Correct: 49/50\nFalse changes: 1 — nb-02\nMissed changes: 0\nWrong details: 0\n');
});

test('split reports the public baseline for both groups without dropping the full score', () => {
  const result = run('--split', join(root, 'examples', 'abstain.jsonl'));
  assert.equal(result.status, 0, result.stderr);
  const groups = result.stdout.split('\n\n');
  assert.equal(groups.length, 3);
  assert.match(groups[0], /^Full set\nCorrect: 25\/50\nFalse changes: 0\nMissed changes: 25 /);
  assert.match(groups[1], /^Original six\nCorrect: 4\/6\nFalse changes: 0\nMissed changes: 2 — nb-01, nb-03\n/);
  assert.match(groups[2], /^Expansion\nCorrect: 21\/44\nFalse changes: 0\nMissed changes: 23 /);
});

test('split still rejects missing predictions before scoring', () => {
  writeFileSync(join(temp, 'short.jsonl'), encode(rows.slice(0, 6)));
  invalid(run('--split', 'short.jsonl'), /missing id nb-07/);
});

test('explicit empty arrays make 25 misses and 25 correct abstentions', () => {
  const result = submit(encode(rows.map(({ id }) => ({ id, changes: [] }))));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'Correct: 25/50\nFalse changes: 0\nMissed changes: 25 — nb-01, nb-03, nb-07, nb-10, nb-11, nb-13, nb-16, nb-17, nb-19, nb-21, nb-23, nb-25, nb-27, nb-28, nb-31, nb-32, nb-34, nb-36, nb-38, nb-40, nb-41, nb-44, nb-45, nb-48, nb-50\nWrong details: 0\n');
});

test('the three error counts are independent, even for several wrong fields', () => {
  const copy = structuredClone(rows);
  copy[1].changes = copy[0].changes;
  copy[0].changes = [];
  copy[2].changes = [{ date: '2032-02-29', time: '00:00', location: 'East Hall' }];
  const result = submit(encode(copy));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'Correct: 47/50\nFalse changes: 1 — nb-02\nMissed changes: 1 — nb-01\nWrong details: 1 — nb-03 (date, time, location)\n');
});

for (const [field, value] of Object.entries({ date: '2031-04-11', time: '19:16', location: 'Wick hall' })) {
  test(`a wrong ${field} alone counts`, () => {
    const copy = structuredClone(rows);
    copy[0].changes[0][field] = value;
    assert.ok(submit(encode(copy)).stdout.endsWith(`Wrong details: 1 — nb-01 (${field})\n`));
  });
}

function invalid(result, error) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, error);
}

test('usage and unreadable predictions fail without a score', () => {
  invalid(run(), /Usage/);
  invalid(run('--split'), /Usage/);
  invalid(run('--other', correct), /Usage/);
  invalid(run('absent.jsonl'), /Cannot read/);
});

const first = rows[0], schedule = first.changes[0];
const replaceFirst = replacement => encode([replacement, ...rows.slice(1)]);
const change = (...changes) => replaceFirst({ id: first.id, changes });

test('a field-like phrase inside a venue is a value, not a duplicate key', () => {
  const result = submit(change({ ...schedule, location: 'The "location": Hall A' }));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Wrong details: 1 — nb-01 \(location\)/);
});

for (const [name, content, error] of [
  ['empty file', '', /missing id/],
  ['omitted empty prediction', encode(rows.filter(row => row.id !== 'nb-06')), /missing id nb-06/],
  ['duplicate record', encode([...rows, first]), /duplicate id/],
  ['duplicate changes field', encode(rows).replace('"changes":', '"changes":[],"changes":'), /duplicate field/],
  ['duplicate nested field', encode(rows).replace('"time":', '"t\\u0069me":"00:00","time":'), /duplicate field/],
  ['unknown ID', replaceFirst({ id: 'other', changes: [] }), /unknown id/],
  ['missing ID', replaceFirst({ changes: [] }), /invalid id/],
  ['broken JSON', encode(rows) + '\n{', /line 51: invalid JSON/],
  ['blank line', encode(rows) + '\n\n', /invalid JSON/],
  ['bad bytes', Buffer.from([255]), /UTF-8/],
  ['null record', replaceFirst(null), /invalid id/],
  ['missing changes', replaceFirst({ id: first.id }), /changes/],
  ['null changes', replaceFirst({ id: first.id, changes: null }), /changes/],
  ['extra field', replaceFirst({ ...first, note: 'yes' }), /changes/],
  ['multiple schedules', change(schedule, schedule), /changes/],
  ['null schedule', change(null), /date, time and location/],
  ['partial schedule', change({ time: '12:00' }), /date, time and location/],
  ['invalid date', change({ ...schedule, date: '2031-02-29' }), /calendar date/],
  ['invalid time', change({ ...schedule, time: '24:00' }), /local time/],
  ['untrimmed location', change({ ...schedule, location: ' Wick Hall' }), /location/],
  ['blank location', change({ ...schedule, location: ' ' }), /location/],
]) {
  test(`rejects ${name} before scoring`, () => invalid(submit(content), error));
}
