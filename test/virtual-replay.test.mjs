import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkPrediction } from '../scoring.mjs';

const root = join(import.meta.dirname, '..');
const dir = 'follow-up/grok-4.7';
const read = file => readFileSync(join(root, file), 'utf8');
const parse = file => read(dir + '/' + file).trimEnd().split('\n').map(JSON.parse);

test('the paired study preserves its cases, key, added instruction and measured files', () => {
  for (const [file, expected] of Object.entries({
    'follow-up/virtual/notices.jsonl': '2d38a2b56c79d4ea1db6d95691262e4e0064565deb2d99aae9d47a5884cc7b6b',
    'follow-up/virtual/expected.jsonl': '441ab08dd095d07b7a956087334b72dcc07ebe6e6f4eb5ee41f0d4e63afc6c08',
    'follow-up/clarified.txt': 'c370e6a2a9dbd2a882d964b5d5593e1196a4c645730f55136e010d7005ce159a',
    [dir + '/original.jsonl']: 'c8692082a9d6e43b219b9531d19bdb0dfe32328b14f930f05998d8325d29b59d',
    [dir + '/clarified.jsonl']: '441ab08dd095d07b7a956087334b72dcc07ebe6e6f4eb5ee41f0d4e63afc6c08',
    [dir + '/tokens.jsonl']: 'c5109a60f6ab3043b070f49605b4cbe64f188ff2373076e764c9ce08bac43f24',
    [dir + '/diagnostic.json']: '9d1317139c215e6aa34fe5b225c3ff15c48f0b82e5108c16b2d14611eee84ca6',
  })) assert.equal(createHash('sha256').update(read(file)).digest('hex'), expected, file);
  const clarification = 'A named virtual room counts as the venue when it replaces the original place to attend. Ignore a broadcast, livestream or overflow room that only adds a viewing option.\n';
  assert.equal(read('follow-up/clarified.txt').replace(clarification, ''), read('protocol/prompt.txt'));
});

test('the two 18-case scores reproduce the comparison without the separate diagnostic', () => {
  const output = execFileSync(process.execPath, [
    'follow-up/compare.mjs', dir + '/original.jsonl', dir + '/clarified.jsonl',
  ], { cwd: root, encoding: 'utf8' });
  assert.ok(read(dir + '/README.md').includes(output.trimEnd()));
  const diagnostic = JSON.parse(read(dir + '/diagnostic.json'));
  assert.deepEqual(Object.keys(diagnostic).sort(), ['clarified','original']);
  for (const arm of ['original','clarified']) {
    assert.equal(diagnostic[arm].id, 'nb-41');
    assert.equal(checkPrediction(diagnostic[arm]), undefined);
    assert.equal(parse(arm + '.jsonl').length, 18);
  }
});

test('each input has two usage records in the scheduled order with consistent token counts', () => {
  const data = parse('tokens.jsonl');
  assert.equal(data.length, 38);
  for (let n = 0; n < 19; n++) {
    const pair = data.slice(n * 2, n * 2 + 2);
    const id = n === 18 ? 'nb-41' : 'vm-' + String(n + 1).padStart(2,'0');
    assert.deepEqual(pair.map(r => r.id), [id,id]);
    assert.deepEqual(pair.map(r => r.arm), n % 2 ? ['clarified','original'] : ['original','clarified']);
    for (const r of pair) {
      assert.deepEqual(Object.keys(r).sort(), [
        'id','arm','prompt','cached','uncached','cacheWrite','completion','reasoning',
        'nonReasoning','total','finish','nativeFinish','provider','model',
      ].sort());
      const diff = (total, part) => total === null || part === null ? null : total - part;
      assert.equal(r.finish, 'stop');
      assert.equal(r.nonReasoning, diff(r.completion,r.reasoning));
      assert.equal(r.uncached, diff(r.prompt,r.cached));
      if (r.total !== null && r.prompt !== null && r.completion !== null) {
        assert.equal(r.total, r.prompt + r.completion);
      }
    }
  }
});
