import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { collect, estimate, schedule, settings } from '../eval/collect.mjs';
import { requestFor } from '../eval/protocol.mjs';

// All requests are intercepted in memory. Neither the module tests nor the CLI
// subprocesses need a real environment variable, account or network connection.
const sentinel = 'synthetic-access-for-offline-tests';
const marker = 'private-response-text';
const capped = { limit: 5, limit_reset: null, limit_remaining: 5 };
const live = (...args) => settings(['--live', '--budget', '5', ...args]);
const single = () => live('--model', 'gpt', '--main-only');
const answer = (model, cost = 0.001) => ({
  model, provider: 'Test Provider', id: marker,
  choices: [{ finish_reason: 'stop', message: { content: '{"changes":[]}', reasoning: marker } }],
  usage: { cost, prompt_tokens: 100, completion_tokens: 12 },
});
const response = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });

function fixture(t, { state = capped, complete = body => response(answer(body.model)) } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'reschedulebench-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'run');
  const read = file => readFileSync(join(folder, file), 'utf8');
  const events = () => read('attempts.jsonl').trimEnd().split('\n').map(JSON.parse);
  const logs = [], calls = [];
  async function fetcher(url, init) {
    const body = init.body && JSON.parse(init.body);
    calls.push({ url, init, body });
    if (url === 'https://openrouter.ai/api/v1/key') return response({ data: state });
    return complete(body, events);
  }
  const io = { folder, key: sentinel, fetcher, log: line => logs.push(line) };
  function assertPrivate() {
    const files = existsSync(folder) ? readdirSync(folder).map(read) : [];
    for (const output of [...files, ...logs]) {
      assert.ok(!output.includes(sentinel));
      assert.ok(!output.includes(marker));
      assert.doesNotMatch(output, /Authorization|Bearer |"messages":|"reasoning":/i);
    }
  }
  return { io, calls, read, events, assertPrivate };
}

test('CLI defaults to a four-model offline plan and never echoes unknown arguments', () => {
  const cli = new URL('../evaluate.mjs', import.meta.url).href;
  function invoke(args) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', [
      "globalThis.fetch = () => { console.error('unexpected network'); process.exit(99); };",
      'process.argv = ["node", "evaluate.mjs", ...' + JSON.stringify(args) + '];',
      'await import(' + JSON.stringify(cli) + ');',
    ].join('\n')], { encoding: 'utf8', env: { OPENROUTER_API_KEY: sentinel } });
    assert.doesNotMatch(result.stdout + result.stderr, /unexpected network/);
    assert.ok(!(result.stdout + result.stderr).includes(sentinel));
    return result;
  }
  const result = invoke([]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /offline plan/);
  assert.match(result.stdout, /344 requests/);
  assert.equal(invoke(['--help']).status, 0);
  assert.equal(invoke(['--live', '--budget', '5.01', sentinel]).status, 1);
  assert.equal(invoke(['--live']).status, 1);
});

test('only an explicit, bounded live plan can reach the key probe', async t => {
  const { io, calls } = fixture(t);
  for (const raw of ['', '0', '-1', '5.01', '1e0', 'NaN', 'Infinity', '0.001']) {
    assert.throws(() => settings(['--live', '--budget', raw]));
  }
  for (const args of [['--budget', '5'], ['--live'], ['--model', 'unknown'],
    ['--model'], ['--budget'], ['--main-only', '--main-only'], ['--live', '--live', '--budget', '5']]) {
    assert.throws(() => settings(args));
  }
  assert.equal(settings(['--budget', '0.25', '--live']).budget, 0.25);
  for (const opts of [settings([]), { ...single(), budget: 6 }, { ...single(), budget: NaN }]) {
    await assert.rejects(collect(opts, io));
  }
  for (const key of ['', 'short', sentinel + '\ninvalid']) {
    await assert.rejects(collect(single(), { ...io, key }));
  }
  assert.equal(calls.length, 0);
  assert.equal(existsSync(io.folder), false);
});

test('invalid lifetime caps, resets and remaining balances fail before collection', async t => {
  for (const patch of [
    { limit: 6 }, { limit: 0 }, { limit: null }, { limit: '5' },
    { limit_reset: 'daily' }, { limit_reset: 'monthly' }, { limit_reset: undefined },
    { limit_remaining: 6 }, { limit_remaining: null }, { limit_remaining: -1 }, { limit_remaining: 0.01 },
  ]) {
    const { io, calls } = fixture(t, { state: { ...capped, ...patch } });
    await assert.rejects(collect(single(), io));
    assert.deepEqual(calls.map(call => call.init.method), ['GET']);
    assert.equal(existsSync(io.folder), false);
  }
  const { io } = fixture(t);
  await assert.rejects(collect({ ...single(), budget: 4 }, io));
});

test('failed preflight requests cannot persist or echo transport errors, even for direct callers', async t => {
  const { io } = fixture(t);
  for (const fetcher of [
    async () => { throw Error(sentinel); },
    async () => ({ ok: true, status: 200, json: () => { throw Error(marker); } }),
    async () => response({ data: capped }, 401),
    async () => response({ data: capped }, 206),
  ]) {
    await assert.rejects(collect(single(), { ...io, fetcher }), error =>
      !error.message.includes(marker) && !error.message.includes(sentinel));
    assert.equal(existsSync(io.folder), false);
  }
});

test('a mocked live CLI halts on a failed case and cannot bill a rerun of the same folder', t => {
  // Copy only public source files into a disposable workspace so real local
  // evaluation directories are neither read nor modified by this test.
  const root = mkdtempSync(join(tmpdir(), 'reschedulebench-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of [
    'evaluate.mjs', 'eval/collect.mjs', 'eval/protocol.mjs', 'eval/models.mjs', 'scoring.mjs',
    'notices.jsonl', 'follow-up/virtual/notices.jsonl', 'protocol/prompt.txt',
    'protocol/response-schema.json', 'follow-up/clarified.txt',
  ]) cpSync(new URL('../' + file, import.meta.url), join(root, file));
  const cli = pathToFileURL(join(root, 'evaluate.mjs')).href;
  const script = [
    'process.argv = ["node", "evaluate.mjs", "--live", "--budget", "5", "--model", "gpt", "--main-only"];',
    'globalThis.fetch = async (url, options) => {',
    '  if (process.env.OPENROUTER_API_KEY) process.exit(99);',
    '  if (options.method === "GET") return Response.json({data: ' + JSON.stringify(capped) + '});',
    '  console.log("mock completion");',
    '  throw Error(options.headers.Authorization);',
    '};',
    'await import(' + JSON.stringify(cli) + ');',
  ].join('\n');
  const invoke = () => spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root, encoding: 'utf8', env: { OPENROUTER_API_KEY: sentinel },
  });
  const first = invoke();
  assert.equal(first.status, 1);
  assert.match(first.stdout, /mock completion/);
  assert.ok(!(first.stdout + first.stderr).includes(sentinel));
  const rerun = invoke();
  assert.equal(rerun.status, 1);
  assert.match(rerun.stderr, /Run already exists/);
  assert.doesNotMatch(rerun.stdout, /mock completion/);
});

test('four models get identical protocol inputs, concurrent lanes and a shared phase boundary', async t => {
  const opts = live();
  assert.deepEqual(opts.chosen.map(m => m.key).sort(), ['claude', 'gemini', 'gpt', 'qwen']);
  const items = schedule(opts);
  assert.equal(items.length, 86);
  const busy = new Set();
  let overlap = false, peak = 0, finished = 0, phaseBoundary;
  const { io, read, calls, events, assertPrivate } = fixture(t, {
    async complete(body) {
      if (busy.has(body.model)) overlap = true;
      busy.add(body.model);
      peak = Math.max(peak, busy.size);
      if (JSON.parse(body.messages[1].content).before === items[50].before && phaseBoundary == null) {
        phaseBoundary = finished;
      }
      await setImmediate();
      busy.delete(body.model);
      finished++;
      return response(answer(body.model));
    },
  });
  const result = await collect(opts, io);
  assert.equal(peak, 4);
  assert.equal(overlap, false);
  assert.equal(phaseBoundary, 200);
  assert.equal(result.completed, 344);
  assert.equal(result.planned, 344);
  assert.equal(result.stopped, false);
  assert.equal(result.reportedUsd, 0.344);
  assert.deepEqual(JSON.parse(read('summary.json')), result);
  assert.equal(JSON.parse(read('plan.json')).requestsPerModel, 86);
  assert.equal(calls.length, 345);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/key');
  for (const { url, init } of calls) {
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer ' + sentinel);
    if (init.method !== 'GET') assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  }
  const history = events();
  assert.equal(history.length, 688);
  for (const model of opts.chosen) {
    const callsForModel = calls.filter(c => c.body?.model === model.id);
    assert.equal(callsForModel.length, 86);
    const records = history.filter(r => r.key === model.key);
    for (const [i, item] of items.entries()) {
      const { init, body } = callsForModel[i];
      assert.equal(init.method, 'POST');
      const expected = requestFor(item, model);
      expected.provider.max_price = { prompt: model.input, completion: model.output, request: 0 };
      assert.deepEqual(body, expected);
      assert.deepEqual(records.slice(i * 2, i * 2 + 2).map(r => [r.suite, r.id, r.status]), [
        [item.suite, item.id, 'started'], [item.suite, item.id, 'accepted'],
      ]);
      const saved = records[i * 2 + 1];
      assert.ok(Number.isFinite(saved.latencyMs) && saved.latencyMs >= 0);
      assert.equal(saved.costUsd, 0.001);
      assert.deepEqual(saved.changes, []);
    }
  }
  assertPrivate();
});

test('an explicit Grok run targets only the requested 50 cases and records true zero cost', async t => {
  const opts = live('--model', 'grok', '--main-only');
  assert.equal(schedule(opts).length, 50);
  assert.match(estimate(opts), /50 requests/);
  const { io, events } = fixture(t, { complete: body => response(answer(body.model, 0)) });
  const result = await collect(opts, io);
  assert.equal(result.completed, 50);
  assert.equal(result.reportedUsd, 0);
  assert.ok(events().every(event => event.key === 'grok' && event.suite === 'main'));
  assert.ok(events().filter(event => event.status === 'accepted').every(event => event.costUsd === 0));
});

test('in-flight requests reserve against the actual remaining key balance', async t => {
  const low = fixture(t, { state: { ...capped, limit_remaining: 0.31 } });
  await assert.rejects(collect(live(), low.io), /sufficient credit/);
  assert.deepEqual(low.calls.map(call => call.init.method), ['GET']);
  assert.equal(existsSync(low.io.folder), false);
  const { io, calls, events } = fixture(t, { state: { ...capped, limit_remaining: 0.32 } });
  const result = await collect(live(), io);
  assert.equal(result.stopped, true);
  assert.equal(calls.length, 5);
  assert.equal(result.completed, 4);
  assert.equal(events().filter(e => e.status === 'started').length, 4);
  const other = fixture(t, { state: { ...capped, limit_remaining: 0.08 } });
  const last = await collect(single(), other.io);
  assert.equal(last.completed, 1);
  assert.equal(last.stopped, true);
});

test('a rejected answer with known cost halts all models and records in-flight charges', async t => {
  const opts = live();
  const { io, calls, events, assertPrivate } = fixture(t, {
    async complete(body) {
      const data = answer(body.model);
      if (body.model === opts.chosen[0].id) data.choices[0].message.content = marker;
      else await setImmediate();
      return response(data);
    },
  });
  const result = await collect(opts, io);
  assert.equal(result.stopped, true);
  assert.equal(result.completed, 3);
  assert.equal(result.reportedUsd, 0.004);
  assert.equal(calls.length, 5);
  assert.equal(events().filter(row => row.status === 'invalid').length, 1);
  assert.ok(events().every(row => row.id === 'nb-01'));
  assertPrivate();
});

test('a local save or log failure stops dispatch and waits for already-started calls', async t => {
  for (const failure of ['save', 'log']) {
    const opts = live();
    let settled = 0;
    const { io, calls, events } = fixture(t, {
      async complete(body) {
        await setImmediate(); // Let all four initial dispatches finish recording their starts.
        if (body.model !== opts.chosen[0].id) await setImmediate();
        else if (failure === 'save') {
          // Turn the synthetic attempt file into a directory so appending
          // fails consistently on Windows and Unix, even as root.
          const path = join(io.folder, 'attempts.jsonl');
          renameSync(path, path + '.bak');
          mkdirSync(path);
        }
        settled++;
        return response(answer(body.model));
      },
    });
    if (failure === 'log') io.log = () => { throw Error(marker); };
    await assert.rejects(collect(opts, io), { message: 'Cannot record collection progress' });
    assert.equal(settled, 4);
    assert.equal(calls.length, 5);
    assert.equal(existsSync(join(io.folder, 'summary.json')), false);
    if (failure === 'log') assert.equal(events().length, 8);
  }
});

test('unknown or invalid charges stop the next request without inventing a zero-cost observation', async t => {
  for (const cost of [null, '0.01', -1]) {
    const { io, calls, events } = fixture(t, { complete: body => response(answer(body.model, cost)) });
    const result = await collect(single(), io);
    assert.equal(result.stopped, true);
    assert.equal(calls.length, 2);
    assert.equal(events()[1].costUsd, null);
  }
});

test('missing cost freezes all lanes while already-started requests finish exactly once', async t => {
  const opts = live();
  const { io, events } = fixture(t, {
    async complete(body) {
      if (body.model === opts.chosen[0].id) return response(answer(body.model, null));
      await setImmediate();
      return response(answer(body.model));
    },
  });
  const result = await collect(opts, io);
  assert.equal(result.stopped, true);
  const rows = events();
  assert.equal(rows.length, 8);
  assert.equal(rows.filter(row => row.status === 'accepted' && row.costUsd === null).length, 1);
  assert.ok(rows.every(row => row.id === 'nb-01'));
});

test('first attempt is logged before sending and failed responses never become predictions', async t => {
  for (const [status, fail] of [
    ['transport', () => { throw Error(sentinel); }],
    ['transport', () => ({ ok: true, status: 200, json: () => { throw Error(marker); } })],
    ['http', () => response({ message: sentinel }, 429)],
    ['invalid', data => { data.choices[0].message.content = marker; }],
    ['invalid', data => { data.choices[0].message.refusal = marker; }],
    ['invalid', data => { data.choices[0].message.reasoning = sentinel; }],
    ['invalid', data => {
      data.choices[0].message.content = JSON.stringify({
        changes: [{ date: '2031-04-10', time: '19:15', location: sentinel }],
      }).replace('synthetic', '\\u0073ynthetic');
    }],
    ['truncated', data => { data.choices[0].finish_reason = 'length'; }],
  ]) {
    let before;
    const { io, calls, events, assertPrivate } = fixture(t, {
      complete(body, history) {
        before = history();
        const data = answer(body.model);
        return fail(data) ?? response(data);
      },
    });
    const result = await collect(single(), io);
    assert.equal(calls.length, 2);
    assert.equal(result.completed, 0);
    assert.equal(before.length, 1);
    assert.equal(before[0].status, 'started');
    assert.deepEqual(events().map(row => row.status), ['started', status]);
    assert.ok(events().every(row => !Object.hasOwn(row, 'changes')));
    assertPrivate();
  }
});

test('racing launches cannot repeat a paid case in the same folder', async t => {
  const { io, calls, events } = fixture(t, { state: { ...capped, limit_remaining: 0.08 } });
  const pair = await Promise.allSettled([collect(single(), io), collect(single(), io)]);
  assert.deepEqual(pair.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(pair.find(r => r.status === 'rejected').reason.code, 'EEXIST');
  assert.equal(calls.filter(call => call.init.method === 'POST').length, 1);
  assert.equal(events().length, 2);
});
