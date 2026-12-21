import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const folder = 'evaluations/grok-4.7';
const read = path => readFileSync(join(root, path), 'utf8');
const digest = path => createHash('sha256').update(read(path)).digest('hex');

test('the recorded Grok run still refers to the same inputs and predictions', () => {
  // A benchmark revision needs a new evaluation or an archived copy of the old inputs.
  for (const [path, expected] of Object.entries({
    'notices.jsonl': '1d18a33ed1886cd55a780e072ee8ed2796887743ff034fa37821685f369fa4c8',
    'expected.jsonl': '0117bc4916097dc43b9691a37be38e715319b39d1b3190d9c6e08efc64434776',
    'protocol/prompt.txt': 'e5ec98cc9401a57cb64490d5bfaeaec7409b549842c3a26f58c15acfcbbba146',
    'protocol/response-schema.json': '45c4a3f1509ba13ed71016d2d9439ece7411ce45304fe69282f26fb686848cee',
    [folder + '/predictions.jsonl']: '42d7f36a42ce5b9b57cdfa790f86ef4246a61841686c5fa81e10b3d301f85864',
  })) assert.equal(digest(path), expected, path);
});

test('the measured comparison and empty baseline replay offline, including both groups', () => {
  const page = read(folder + '/README.md');
  for (const [label, file] of [
    ['Grok 4.7', folder + '/predictions.jsonl'],
    ['Always empty', 'examples/abstain.jsonl'],
  ]) {
    const output = execFileSync(process.execPath, ['score.mjs', '--split', file], {cwd:root, encoding:'utf8'});
    const groups = output.trimEnd().split('\n\n');
    assert.equal(groups.length, 3);
    if (label === 'Grok 4.7') assert.ok(read('evaluations/README.md').includes(groups[0]));
    for (const group of groups) {
      const [name, ...lines] = group.split('\n');
      const counts = lines.map(line => line.split(': ')[1].split(' ')[0]);
      assert.equal(counts.length, 4);
      const row = '| ' + [name, label, ...counts].join(' | ') + ' |';
      assert.ok(page.includes(row), 'Missing replay row ' + row);
    }
  }
});

test('the README quotes the actual update and clarification, and the repeat stays separate', () => {
  const page = read('evaluations/README.md');
  const byId = (file, id) => read(file).trimEnd().split('\n').map(JSON.parse).find(row => row.id === id);
  const id = 'nb-41';
  assert.ok(page.includes('> ' + byId('notices.jsonl', id).after));
  const original = read('protocol/prompt.txt').split('\n');
  const added = read('follow-up/clarified.txt').split('\n').filter(line => !original.includes(line));
  assert.equal(added.length, 1);
  assert.ok(page.includes('> ' + added[0]));
  assert.deepEqual(byId(folder + '/predictions.jsonl', id).changes, []);
  const expected = byId('expected.jsonl', id);
  const repeats = JSON.parse(read('follow-up/grok-4.7/diagnostic.json'));
  assert.deepEqual(repeats, { original: expected, clarified: expected });
});
