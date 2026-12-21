import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { additions, models } from './models.mjs';
import { plan, requestFor, parseReply } from './protocol.mjs';

const endpoint = 'https://openrouter.ai/api/v1/';
const reserve = 0.08; // USD held for each in-flight request, on top of the key's hard limit.

export function settings(args) {
  const opts = { live: false, budget: null, chosen: additions, mainOnly: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (seen.has(arg)) throw Error('Repeated option');
    seen.add(arg);
    if (arg === '--live') opts.live = true;
    else if (arg === '--main-only') opts.mainOnly = true;
    else if (arg === '--model') {
      const id = args[++i];
      const model = models.find(m => m.key === id);
      if (!model) throw Error('Unknown model key');
      opts.chosen = [model];
    } else if (arg === '--budget') {
      const raw = args[++i];
      if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || !(Number(raw) > 0 && Number(raw) <= 5)) {
        throw Error('Budget must be a positive dollar amount up to 5');
      }
      opts.budget = Number(raw);
    } else throw Error('Unknown option');
  }
  if (opts.live !== (opts.budget !== null)) throw Error('Use --live and --budget together');
  return opts;
}

export const schedule = opts => plan().filter(t => !opts.mainOnly || t.suite === 'main');
export function estimate(opts) {
  const n = schedule(opts).length;
  const price = opts.chosen.reduce((sum, m) => sum + n * (1700 * m.input + 400 * m.output) / 1e6, 0);
  return [
    'RescheduleBench 1.1.0 · OpenRouter · ' + (opts.live ? 'live' : 'offline plan'),
    ...opts.chosen.map(m => m.id + ' · ' + n + ' requests · temperature ' +
      (m.temperature ?? 'omitted') + ' · $' + m.input + '/$' + m.output + ' per million input/output tokens'),
    (n * opts.chosen.length) + ' requests · estimate $' + price.toFixed(2) +
      ' at 1,700 input and 400 output tokens per call. Actual usage varies.',
    'No retries. Strict JSON schema. Requested output limit 2,048 tokens.',
  ].join('\n');
}

async function send(fetcher, path, key, body) {
  const response = await fetcher(endpoint + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(120_000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) return { http: response.status };
  return { http: response.status, data: await response.json() };
}

export async function collect(opts, { key, folder, fetcher = fetch, log = console.log }) {
  if (!opts.live || !Number.isFinite(opts.budget) || opts.budget <= 0 || opts.budget > 5) {
    throw Error('Missing explicit budget');
  }
  if (!key || !/^[\x21-\x7e]{16,512}$/.test(key)) throw Error('Missing or invalid key');
  const items = schedule(opts);
  let state;
  try {
    const check = await send(fetcher, 'key', key);
    if (check.http === 200) state = check.data?.data;
  } catch {
    throw Error('Cannot verify OpenRouter credit limit');
  }
  if (!(Number.isFinite(state?.limit) && state.limit > 0 && state.limit <= opts.budget &&
      state.limit_reset === null && Number.isFinite(state.limit_remaining) &&
      state.limit_remaining <= state.limit && state.limit_remaining >= reserve * opts.chosen.length)) {
    throw Error('Use a dedicated non-resetting key within the budget with sufficient credit');
  }

  // A new directory per collection. Even concurrent launches cannot reuse it.
  mkdirSync(folder, { mode: 0o700 });
  const manifest = {
    version: '1.1.0', startedAt: new Date().toISOString(), mainOnly: opts.mainOnly,
    models: opts.chosen, requestsPerModel: items.length, maxTokens: 2048, stream: false,
  };
  writeFileSync(join(folder, 'plan.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  let spent = 0, held = 0, stopped = false, completed = 0;
  const maximum = Math.min(opts.budget, state.limit_remaining);
  function save(event, message) {
    try {
      appendFileSync(join(folder, 'attempts.jsonl'), JSON.stringify(event) + '\n', { mode: 0o600 });
      if (message) log(message);
    } catch {
      stopped = true;
      throw Error('Cannot record collection progress');
    }
  }
  async function lane(model, cases) {
    for (const item of cases) {
      if (stopped || spent + held + reserve > maximum) {
        stopped = true;
        return false;
      }
      const body = requestFor(item, model);
      body.provider.max_price = { prompt: model.input, completion: model.output, request: 0 };
      const meta = { key: model.key, suite: item.suite, id: item.id };
      const label = [model.key, item.suite, item.id].join(' ');
      held += reserve;
      save({ ...meta, status: 'started', at: new Date().toISOString() });
      const start = performance.now();
      let reply;
      try {
        reply = await send(fetcher, 'chat/completions', key, body);
      } catch {
        stopped = true;
        save({ ...meta, status: 'transport' }, label + ' stopped transport');
        return false;
      }
      const latencyMs = Math.round(performance.now() - start);
      const { http, data } = reply;
      const reported = data?.usage?.cost;
      const costUsd = Number.isFinite(reported) && reported >= 0 ? reported : null;
      held -= reserve;
      if (costUsd === null) stopped = true;
      else spent += costUsd;

      let parsed;
      try {
        if (http !== 200 || JSON.stringify(data).includes(key)) throw Error();
        parsed = parseReply(data, item, model);
        if (JSON.stringify(parsed).includes(key)) throw Error();
      } catch {
        // Export requires every planned first response, even when the failed
        // request had a known cost. Further requests cannot repair this run.
        stopped = true;
        const status = http !== 200 ? 'http' : data?.choices?.[0]?.finish_reason === 'length'
          ? 'truncated' : 'invalid';
        const recognized = data?.model === model.id || model.returnedIds.includes(data?.model);
        const stop = data?.choices?.[0]?.finish_reason === 'stop';
        save({ ...meta, status, http, costUsd, latencyMs, recognized, stop },
          label + ' stopped ' + status + ' ' + http);
        return false;
      }
      const { changes, provider, returnedModel, usage } = parsed;
      completed++;
      const progress = completed % 10 === 0 || completed <= opts.chosen.length;
      save({ ...meta, status: 'accepted', changes, provider, returnedModel, latencyMs, ...usage },
        progress && 'Saved ' + completed + ' · reported USD ' + spent.toFixed(6));
      if (costUsd === null || spent >= maximum) stopped = true;
    }
    return true;
  }

  // Finish the main set across models before beginning the paired follow-up.
  // A model has at most one in-flight request and no shared conversation.
  for (const cases of [items.filter(t => t.suite === 'main'), items.filter(t => t.suite !== 'main')]) {
    if (stopped || !cases.length) break;
    // A local error must stop dispatch immediately, but do not return while
    // another model still has a billable request in flight.
    const results = await Promise.allSettled(opts.chosen.map(m => lane(m, cases)));
    const failure = results.find(r => r.status === 'rejected');
    if (failure) throw failure.reason;
  }
  const summary = { completed, planned: items.length * opts.chosen.length,
    reportedUsd: Number(spent.toFixed(9)), stopped, finishedAt: new Date().toISOString() };
  writeFileSync(join(folder, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  return summary;
}
