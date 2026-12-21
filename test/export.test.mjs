import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, settings } from '../eval/collect.mjs';
import { plan } from '../eval/protocol.mjs';
import { exportRun } from '../export.mjs';

const lines = file => readFileSync(file, 'utf8').trimEnd().split('\n');
const cli = (...args) => spawnSync(process.execPath,
  [join(import.meta.dirname, '..', 'export.mjs'), ...args], { encoding: 'utf8' });

async function fixture(t, full = false) {
  const root = mkdtempSync(join(tmpdir(), 'bench-export-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'private-input');
  const flags = full ? [] : ['--model', 'gpt', '--main-only'];
  await collect(settings(['--live', '--budget', '5', ...flags]), {
    key: 'synthetic-access-for-offline-tests', folder: source, log() {},
    fetcher: async (_, init) => ({
      ok: true, status: 200,
      json: async () => init.method === 'GET'
        ? { data: { limit: 5, limit_remaining: 5, limit_reset: null } }
        : {
          model: JSON.parse(init.body).model, provider: 'Mock Provider',
          choices: [{ finish_reason: 'stop', message: { content: '{"changes":[]}' } }],
          usage: { cost: 0.001, prompt_tokens: 100, completion_tokens: 20 },
        },
    }),
  });
  return { source, out: join(root, 'candidate') };
}

test('full offline collection exports only paired prediction and metrics files in suite order', async t => {
  const { source, out } = await fixture(t, true);
  exportRun(source, out);
  assert.deepEqual(readdirSync(out).sort(), ['claude', 'gemini', 'gpt', 'qwen']);
  for (const key of readdirSync(out)) {
    const dir = join(out, key);
    assert.equal(readdirSync(dir).length, 6);
    for (const suite of ['main', 'original', 'clarified']) {
      const ids = plan().filter(item => item.suite === suite).map(item => item.id);
      const predictions = lines(join(dir, suite + '.jsonl')).map(JSON.parse);
      const metrics = lines(join(dir, suite + '.metrics.jsonl')).map(JSON.parse);
      assert.deepEqual(predictions, ids.map(id => ({ id, changes: [] })));
      assert.deepEqual(metrics.map(row => row.id), ids);
      for (const row of metrics) {
        assert.deepEqual(Object.keys(row), ['id', 'provider', 'returnedModel', 'latencyMs',
          'costUsd', 'promptTokens', 'completionTokens', 'reasoningTokens', 'cachedTokens']);
        assert.equal(row.costUsd, 0.001);
      }
    }
  }
});

test('CLI supports a single main suite and refuses to reuse a destination', async t => {
  const { source, out } = await fixture(t);
  const fileIn = join(source, 'attempts.jsonl');
  const events = lines(fileIn);
  const schedule = { date: '2027-05-01', time: '13:00', location: 'https://example.org/room' };
  events[1] = JSON.stringify({ ...JSON.parse(events[1]), changes: [schedule] });
  writeFileSync(fileIn, events.join('\n'));
  assert.equal(cli(source, out).status, 0);
  assert.deepEqual(readdirSync(join(out, 'gpt')).sort(), ['main.jsonl', 'main.metrics.jsonl']);
  const file = join(out, 'gpt', 'main.jsonl');
  assert.deepEqual(JSON.parse(lines(file)[0]).changes, [schedule]);
  writeFileSync(file, 'keep');
  assert.equal(cli(source, out).status, 1);
  assert.equal(readFileSync(file, 'utf8'), 'keep');
});

test('rejects dropped, duplicate, reordered, failed, malformed or unsafe attempts before writing', async t => {
  const { source, out } = await fixture(t);
  const file = join(source, 'attempts.jsonl');
  const [a, b, c, d, ...rest] = lines(file);
  const bad = patch => [a, JSON.stringify({ ...JSON.parse(b), ...patch }), c, d];
  for (const head of [
    [a, b], [a, b, a, b], [c, d, a, b], [a, c, b, d], [a, b, '', c, d],
    [a, b.replace('{', '{"id":"duplicate",'), c, d], [a, '{', c, d],
    bad({ status: 'invalid' }), bad({ changes: [{}] }), bad({ promptTokens: -1 }),
    bad({ latencyMs: null }), bad({ costUsd: null }), bad({ returnedModel: 'other' }),
    bad({ raw: 'private' }), bad({ key: '../escape' }), bad({ provider: 'Bearer secret' }),
    bad({ changes: [{ date: '2027-05-01', time: '13:00', location: 'name@example.org' }] }),
  ]) {
    writeFileSync(file, [...head, ...rest].join('\n'));
    assert.throws(() => exportRun(source, out));
    assert.equal(existsSync(out), false);
  }
});

test('rejects altered plans and incomplete or inconsistent summaries without echoing input', async t => {
  const { source, out } = await fixture(t);
  for (const [name, patches] of [
    ['plan.json', [{ maxTokens: 512 }, { models: [] }, { extra: true }]],
    ['summary.json', [{ stopped: true }, { completed: 49 }, { reportedUsd: 0 }, { extra: true }]],
  ]) {
    const file = join(source, name);
    const original = readFileSync(file, 'utf8');
    for (const patch of patches) {
      writeFileSync(file, JSON.stringify({ ...JSON.parse(original), ...patch }));
      assert.throws(() => exportRun(source, out));
    }
    const firstKey = Object.keys(JSON.parse(original))[0];
    writeFileSync(file, original.replace('{', '{"' + firstKey + '":0,'));
    assert.throws(() => exportRun(source, out));
    writeFileSync(file, original);
  }
  writeFileSync(join(source, 'summary.json'), 'private-data');
  const result = cli(source, out);
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout + result.stderr, /private|bench-export|SyntaxError/i);
  assert.equal(existsSync(out), false);
});
