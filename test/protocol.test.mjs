import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkNotice, checkPrediction } from '../scoring.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const rows = name => read(name).trimEnd().split(/\r?\n/).map(JSON.parse);
const pairs = rows('notices.jsonl');
const expected = rows('expected.jsonl');

test('wrong input schema cannot pass as a notice or an empty prediction', () => {
  assert.equal(checkNotice(pairs[0]), undefined);
  assert.ok(checkNotice({ ...pairs[0], changes: [] }));
  assert.ok(checkNotice({ ...pairs[0], before: ' ' }));
  assert.ok(checkNotice({ ...pairs[0], after: 12 }));
  assert.ok(checkPrediction({ id: null, changes: [] }));
});

test('balanced corpus with stable IDs and a rationale for every label', () => {
  const notes = read('RATIONALE.md');
  assert.equal(pairs.length,50);
  assert.equal(expected.length,50);
  assert.equal(expected.filter(row => row.changes.length).length,25);
  assert.equal(new Set(pairs.map(p => p.before)).size,50);
  assert.equal(new Set(pairs.map(p => p.after)).size,50);
  for (const [i,pair] of pairs.entries()) {
    const id = 'nb-' + String(i+1).padStart(2,'0');
    assert.equal(pair.id,id);
    const answer = expected.find(row => row.id === id);
    assert.equal(checkPrediction(answer),undefined);
    const [meeting] = answer.changes;
    if (meeting) assert.ok((pair.before + ' ' + pair.after).includes(meeting.location), id);
    assert.ok(notes.includes('| ' + id + ' | ' + (meeting ? 'Yes' : 'No') + ' |'),id);
  }
});

test('empty baseline and the isolated tentative-move error remain reproducible', () => {
  assert.deepEqual(rows('examples/abstain.jsonl'), pairs.map(({id}) => ({id,changes:[]})));
  const flawed = rows('examples/flawed.jsonl');
  assert.equal(flawed[1].changes.length,1);
  flawed[1].changes = [];
  assert.deepEqual(flawed,expected);
});

test('protocol lets the caller assign IDs and supplies no keyed cases', () => {
  const schema = JSON.parse(read('protocol/response-schema.json'));
  assert.deepEqual(schema.required,['changes']);
  assert.deepEqual(schema.properties.changes.items.required,['date','time','location']);
  assert.doesNotMatch(read('protocol/prompt.txt'), /nb-\d|Wick Hall|Seed Loft/);
});

test('the README starter scores 25/50 and stops before extraction on rerun', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'reschedulebench-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const local = join(cwd, 'local');
  mkdirSync(local);
  for (const file of ['notices.jsonl', 'scoring.mjs']) writeFileSync(join(cwd, file), read(file));

  const starter = read('protocol/README.md').match(/```js\r?\n([\s\S]*?)\r?\n```/)[1];
  const script = join(local, 'extract.mjs');
  const output = join(local, 'predictions.jsonl');
  writeFileSync(script, starter);
  execFileSync(process.execPath, [script], { cwd });
  const scorer = join(import.meta.dirname, '..', 'score.mjs');
  const result = execFileSync(process.execPath, [scorer, '--split', output], { cwd, encoding: 'utf8' });
  assert.match(result, /^Full set\nCorrect: 25\/50\n/);

  const previous = readFileSync(output);
  const guarded = starter.replace('return [];', "throw new Error('Unexpected extractor call');");
  assert.notEqual(guarded, starter);
  writeFileSync(script, guarded);
  const rerun = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  assert.equal(rerun.status, 1);
  assert.doesNotMatch(rerun.stderr, /Unexpected extractor call/);
  assert.match(rerun.stderr, /Move local\/predictions\.jsonl/);
  assert.deepEqual(readFileSync(output), previous);
});
