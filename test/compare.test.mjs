import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';

const root = resolve(import.meta.dirname, '../follow-up');
const temp = mkdtempSync(join(tmpdir(), 'virtual-meetings-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const read = name => readFileSync(join(root, 'virtual', name), 'utf8').trimEnd().split(/\r?\n/).map(JSON.parse);
const key = read('expected.jsonl');
const encode = rows => rows.map(row => JSON.stringify(row)).join('\r\n') + '\r\n';

function run(...args) {
  const result = spawnSync(process.execPath, [join(root, 'compare.mjs'), ...args], { cwd: temp, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function compare(first, second) {
  writeFileSync(join(temp, 'first.jsonl'), first);
  writeFileSync(join(temp, 'second.jsonl'), second);
  return run('first.jsonl', 'second.jsonl');
}

test('each virtual meeting has three distinct updates with exactly one replacement', () => {
  const notices = read('notices.jsonl');
  const groups = Object.groupBy(notices, row => row.before);
  assert.equal(Object.keys(groups).length, 6);
  for (const group of Object.values(groups)) {
    assert.equal(group.length, 3);
    assert.equal(new Set(group.map(row => row.after)).size, 3);
    const moves = group.flatMap(({ id }) => key.find(row => row.id === id).changes);
    assert.equal(moves.length, 1);
    assert.ok(group.some(row => row.after.includes(moves[0].location)));
  }
});

test('the empty baseline scores 12/18 and shuffled rows pair by ID', () => {
  const empty = key.map(({ id }) => ({ id, changes: [] }));
  const shuffled = key.toReversed().map(({ id, changes }) => ({ changes, id }));
  const result = compare(encode(empty), encode(shuffled));
  assert.equal(result.status, 0, result.stderr);
  const moves = key.filter(row => row.changes.length).map(row => row.id).sort().join(', ');
  assert.ok(result.stdout.includes('Original prompt\nCorrect: 12/18\nFalse changes: 0\nMissed changes: 6 — ' + moves));
  assert.ok(result.stdout.includes('Clarified prompt\nCorrect: 18/18'));
  assert.ok(result.stdout.includes('Improved: 6 — ' + moves + '\nRegressed: 0\nBoth correct: 12 — '));
  assert.match(result.stdout, /Both incorrect: 0\n$/);
});

test('equal accuracy can hide both an improvement and a regression', () => {
  const [miss, detail] = key.filter(row => row.changes.length);
  const extra = key.find(row => !row.changes.length);
  const original = structuredClone(key);
  const clarified = structuredClone(key);
  original.find(row => row.id === miss.id).changes = [];
  clarified.find(row => row.id === extra.id).changes = miss.changes;
  for (const rows of [original, clarified]) {
    rows.find(row => row.id === detail.id).changes[0].location += ' Annex';
  }
  const result = compare(encode(original), encode(clarified));
  assert.equal(result.status, 0, result.stderr);
  const [first, second, pairs] = result.stdout.trimEnd().split('\n\n');
  assert.ok(first.includes('Correct: 16/18\nFalse changes: 0\nMissed changes: 1 — ' + miss.id));
  assert.ok(second.includes('Correct: 16/18\nFalse changes: 1 — ' + extra.id));
  for (const report of [first, second]) {
    assert.ok(report.endsWith('Wrong details: 1 — ' + detail.id + ' (location)'));
  }
  const both = key.map(row => row.id).filter(id => ![miss.id, detail.id, extra.id].includes(id)).sort();
  assert.equal(pairs, [
    'Paired outcomes', 'Improved: 1 — ' + miss.id, 'Regressed: 1 — ' + extra.id,
    'Both correct: 15 — ' + both.join(', '), 'Both incorrect: 1 — ' + detail.id,
  ].join('\n'));
});

test('invalid input in either arm never prints a partial comparison', () => {
  const valid = encode(key);
  const [first, ...rest] = key;
  const replace = row => encode([row, ...rest]);
  for (const [invalid, error] of [
    [encode(rest), /missing id/],
    [encode([...key, first]), /duplicate id/],
    [replace({ ...first, id: 'nb-41' }), /unknown id/],
    [replace({ ...first, note: 'extra' }), /expected id and changes/],
    [replace({ id: first.id, changes: null }), /expected id and changes/],
    [valid.replace('"id":', '"i\\u0064":"other","id":'), /duplicate field/],
    [valid + '\n', /invalid JSON/],
    [Buffer.from([255]), /UTF-8/],
  ]) {
    for (const [a, b] of [[invalid, valid], [valid, invalid]]) {
      const result = compare(a, b);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, error);
    }
  }
});

test('help, missing files and invalid arguments have distinct outcomes', () => {
  assert.equal(run('--help').status, 0);
  assert.match(run('--help').stdout, /original.jsonl clarified.jsonl/);
  for (const args of [[], ['one'], ['one', 'two', 'three'], ['--other', 'two']]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage/);
  }
  assert.match(run('missing', 'missing').stderr, /Cannot read original predictions/);
});
