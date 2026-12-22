import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { collect, options, estimate, record, request, schedule } from '../challenge/collect.mjs';
import { models } from '../challenge/models.mjs';
import { report } from '../challenge/report.mjs';

const key = 'synthetic-test-credential';
const own = (file, dir = join(import.meta.dirname, '..')) => readFileSync(join(dir, file), 'utf8');
const config = options(['--live', '--budget', '4']);
const limits = { limit: 4, limit_remaining: 4, limit_reset: null };
function mock(body, content = '{"changes":[]}') {
  return { model: body.model, provider: 'Mock', id: 'private-request', choices: [{
    finish_reason: 'stop', message: { content, reasoning: 'private-thought' },
  }], usage: { cost: 0.000001, completion_tokens: 16, prompt_tokens: 100 } };
}
function harness(t, { reply = mock, state = limits, code = 200 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'challenge-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'run');
  const calls = [], logs = [];
  const fetcher = async (url, args) => {
    assert.equal(args.redirect, 'error');
    assert.equal(args.headers.Authorization, 'Bearer ' + key);
    if (args.method === 'GET') {
      assert.equal(url, 'https://openrouter.ai/api/v1/key');
      return { status: 200, json: async () => ({ data: state }) };
    }
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(args.body);
    calls.push(body);
    return { status: code, json: async () => reply(body) };
  };
  return { run: (cfg = config, extra = {}) => collect(cfg, { ...extra, folder, key, fetcher, log: s => logs.push(s) }),
    folder, calls, logs };
}

test('v1.2 is offline by default and requires explicit, bounded live options', () => {
  for (const args of [['--live'], ['--budget','4'], ['--live','--budget','4.01'], ['--live','--budget','0'],
    ['--live','--budget','NaN'], ['--live','--live'], ['--model','unknown'], ['--key',key]]) {
    assert.throws(() => options(args));
  }
  const plan = options([]);
  assert.equal(plan.live, false);
  assert.match(estimate(plan), /960 calls/);
  assert.match(estimate(options(['--model','grok'])), /96 calls/);
  const child = spawnSync(process.execPath, ['challenge/run.mjs'], {
    cwd: join(import.meta.dirname, '..'), encoding: 'utf8', env: { OPENROUTER_API_KEY: key },
  });
  assert.equal(child.status, 0);
  assert.match(child.stdout, /Offline plan only/);
  assert.ok(!child.stdout.includes(key));
});

test('all ten models get the same counterbalanced pairs and schema without IDs, notes or labels', () => {
  const cases = own('challenge/notices.jsonl').trim().split('\n').map(JSON.parse);
  const items = schedule();
  assert.equal(items.length, 96);
  const schema = JSON.parse(own('protocol/response-schema.json'));
  for (const [i, item] of items.entries()) {
    const { before, after, id } = cases[Math.floor(i / 2)];
    assert.equal(item.id, id);
    assert.equal(item.prompt, [0, 3].includes(i % 4) ? 'original' : 'guided');
    for (const model of models) {
      const body = request({ ...item, expected: ['private'] }, model);
      assert.deepEqual(body.messages, [
        { role: 'system', content: own(item.prompt === 'original' ? 'protocol/prompt.txt' : 'challenge/guided.txt').trim() },
        { role: 'user', content: JSON.stringify({ before, after }) },
      ]);
      assert.deepEqual(body.response_format.json_schema, { name: 'schedule', strict: true, schema });
      assert.equal(body.max_tokens, 2048);
      assert.equal(body.temperature, model.temperature ?? undefined);
      assert.deepEqual(body.provider, { require_parameters: true, data_collection: 'deny',
        max_price: { prompt: model.input, completion: model.output, request: 0 } });
    }
  }
});

test('no paid dispatch with missing, resetting, excessive, or insufficient limits', async t => {
  for (const state of [null, {}, ...[{limit:5},{limit:null},{limit:0},{limit_reset:'monthly'},
    {limit_remaining:0.5},{limit_remaining:null},{limit_remaining:5}].map(o => ({...limits,...o}))]) {
    const h = harness(t, {state});
    await assert.rejects(h.run(), /dedicated key/);
    assert.equal(h.calls.length, 0);
    assert.ok(!existsSync(h.folder));
  }
  const h = harness(t);
  await assert.rejects(h.run({...config,budget:4.01}));
  await assert.rejects(h.run({...config,live:false}));
  assert.equal(h.calls.length,0);
});

test('collection accounts for all first answers, exports only complete lanes and never overwrites', async t => {
  const h = harness(t);
  const summary = await h.run();
  assert.equal(summary.completed, 960);
  assert.equal(summary.reportedUsd, 0.000960);
  assert.equal(summary.stopped,false);
  assert.equal(h.calls.length,960);
  const snapshot = report(join(h.folder, 'complete'));
  assert.equal(snapshot.models.length,10);
  for (const m of snapshot.models) {
    assert.equal(m.guided.correct,24);
    assert.equal(m.original.correct,24);
  }
  for (const value of [key,'private-thought','private-request']) {
    assert.ok(!own('progress.jsonl',h.folder).includes(value));
    assert.ok(!h.logs.join(' ').includes(value));
  }
  await assert.rejects(h.run(), { code:'EEXIST' });
  assert.equal(h.calls.length,960);
});

test('fail closed on unknowable charges, leaked credentials, changed route or interrupted transport', async t => {
  for (const reply of [
    body => ({...mock(body),usage:{}}), body => ({...mock(body),model:'another/model'}),
    body => ({...mock(body),id:key}), () => {throw Error(key)},
  ]) {
    const h = harness(t,{reply});
    assert.equal((await h.run()).stopped,true);
    assert.ok(h.calls.length <= models.length);
    assert.ok(!own('progress.jsonl', h.folder).includes(key));
    assert.throws(() => report(join(h.folder, 'complete')));
  }
});

test('reserve covers concurrent lanes and a depleted key cannot launch the next request', async t => {
  const h = harness(t,{state:{...limits,limit_remaining:0.80},reply:body=>({...mock(body),usage:{cost:0.08}})});
  const result = await h.run();
  assert.equal(result.stopped,true);
  assert.equal(result.reportedUsd,0.80);
  assert.equal(h.calls.length,10);
  assert.throws(() => report(join(h.folder,'complete')));
});

test('refusals, truncation and bad outputs stay distinct from an explicit abstention', () => {
  const model = models[0];
  const item = schedule()[0];
  const body = request(item,model);
  for (const [type,mod] of [['truncated',{finish_reason:'length'}],['refusal',{message:{refusal:'denied'}}],
    ['invalid',{message:{content:'{"changes":[],"changes":[]}'}}],['invalid',{message:{content:'{}'}}]]) {
    const data = mock(body);
    Object.assign(data.choices[0],mod);
    const result = record(data,item,model,42);
    assert.equal(result.status,type);
    assert.equal(result.changes,null);
    assert.equal(result.latencyMs,42);
    assert.equal(result.costUsd,data.usage.cost);
  }
  assert.deepEqual(record(mock(body),item,model,42).changes,[]);
});

test('extension roster is disjoint and the shared key needs enough remaining credit for both groups', async t => {
  const initial = options(['--group', 'initial']);
  const extension = options(['--group', 'extension', '--live', '--budget', '4']);
  assert.deepEqual([...initial.selected, ...extension.selected], models);
  assert.deepEqual(extension.selected.map(m => m.key), ['claude', 'mistral', 'deepseek']);
  assert.throws(() => options(['--group', 'initial', '--model', 'grok']));
  assert.throws(() => options(['--model', 'mini', '--group', 'extension']));
  for (const remaining of [2.22, 1.85]) {
    const h = harness(t, {state: {...limits, limit_remaining: remaining}});
    await assert.rejects(h.run(extension, {priorUsd: 0.15, reserveUsd: 2}), /dedicated key/);
    assert.equal(h.calls.length, 0);
  }
  const delayed = harness(t);
  await assert.rejects(delayed.run(extension, {priorUsd: 3.65}), /dedicated key/);
  assert.equal(delayed.calls.length, 0);
  const h = harness(t, {state: {...limits, limit_remaining: 3.7}});
  const run = await h.run(extension, {priorUsd: 0.15, reserveUsd: 2});
  assert.equal(run.completed, 288);
  assert.equal(run.stopped, false);
});
