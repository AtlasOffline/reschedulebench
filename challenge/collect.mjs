import { hash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseReply, providerLabel, replyMetrics, requestFor } from '../eval/protocol.mjs';
import { extension, models } from './models.mjs';

const api = 'https://openrouter.ai/api/v1/';
const hold = 80_000; // Reserve eight cents per in-flight call, in microdollars.
const maxBudget = 4;
const digests = {
  'notices.jsonl': 'd5961893fc63c8cebc7956e656b28a4f9636aa449f25b6a3fa8bf07d9087a7aa',
  'guided.txt': 'cfbc94352c98eb3ec0a5895db4f884e9ab14ac2266eefd04984b0d545c6b3c40',
};

function frozen(name) {
  const raw = readFileSync(join(import.meta.dirname, name), 'utf8');
  if (hash('sha256', raw) !== digests[name]) throw Error('Challenge input changed');
  return raw.trim();
}

export function schedule() {
  return frozen('notices.jsonl').split('\n').flatMap((line, index) => {
    const { id, before, after } = JSON.parse(line);
    const order = index % 2 ? ['guided', 'original'] : ['original', 'guided'];
    return order.map(prompt => ({ id, before, after, prompt }));
  });
}

export function request(item, model) {
  const body = requestFor({ ...item, suite: 'original' }, model);
  if (item.prompt === 'guided') body.messages[0].content = frozen('guided.txt');
  else if (item.prompt !== 'original') throw Error('Unknown prompt');
  body.provider.max_price = { prompt: model.input, completion: model.output, request: 0 };
  return body;
}

export function options(args) {
  let live = false, budget = null, selected = models;
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (seen.has(flag)) throw Error('Repeated option');
    seen.add(flag);
    if (flag === '--live') live = true;
    else if (flag === '--budget') {
      const value = args[++i];
      if (!/^\d(?:\.\d{1,2})?$/.test(value) || !(+value > 0 && +value <= maxBudget)) {
        throw Error('Provide a positive budget up to $4');
      }
      budget = +value;
    } else if (flag === '--group') {
      if (seen.has('--model')) throw Error('Use one selector');
      const group = args[++i];
      if (!['initial', 'extension'].includes(group)) throw Error('Unknown group');
      selected = group === 'extension' ? extension : models.filter(m => !extension.includes(m));
    } else if (flag === '--model') {
      if (seen.has('--group')) throw Error('Use one selector');
      const name = args[++i];
      selected = models.filter(m => m.key === name);
      if (!selected.length) throw Error('Unknown model key');
    } else throw Error('Unknown option');
  }
  if (live !== (budget !== null)) throw Error('Use --live and --budget together');
  return { live, budget, selected };
}

export function estimate({ selected }) {
  const count = schedule().length;
  const cost = m => count * (1700 * m.input + 400 * m.output) / 1e6;
  return [
    'RescheduleBench 1.2.0 · Original and Guided · ' + count + ' calls per model',
    ...selected.map(m => [m.key, m.id, '$' + cost(m).toFixed(3)].join(' · ')),
    count * selected.length + ' calls · estimate $' + selected.reduce((s,m) => s + cost(m), 0).toFixed(2)
      + ' assuming 1,700 input and 400 output tokens per call. Actual charges vary.',
    'No client retries. Strict schema. Requested max_tokens 2,048. Maximum budget $4.',
  ].join('\n');
}

// Reject routing or accounting failures. A charged but unusable answer is a scored
// failure, never an empty prediction and never a reason to ask for another try.
export function record(data, item, model, latencyMs) {
  const usage = replyMetrics(data?.usage ?? {});
  if (usage.costUsd === null || data?.error ||
      !(data?.model === model.id || model.returnedIds.includes(data?.model)) ||
      !Array.isArray(data.choices) || data.choices.length !== 1 || data.choices[0]?.error) {
    throw Error('Unexpected route, missing usage or API error');
  }
  const choice = data.choices[0];
  const result = { id: item.id, prompt: item.prompt, status: 'accepted', changes: null,
    provider: providerLabel(data.provider), returnedModel: data.model, latencyMs, ...usage };
  try {
    result.changes = parseReply(data, item, model).changes;
  } catch {
    result.status = choice?.finish_reason === 'length' ? 'truncated'
      : choice?.message?.refusal || choice?.finish_reason === 'content_filter' ? 'refusal' : 'invalid';
  }
  return result;
}

export async function collect({ live, budget, selected }, {
  folder, key, fetcher = fetch, log = console.log, priorUsd = 0, reserveUsd = 0,
}) {
  if (!live || !Number.isFinite(budget) || !(budget > 0 && budget <= maxBudget) ||
      ![priorUsd, reserveUsd].every(v => Number.isFinite(v) && v >= 0) ||
      !selected.length || new Set(selected).size !== selected.length || selected.some(m => !models.includes(m))) {
    throw Error('Invalid run plan');
  }
  if (typeof key !== 'string' || !/^[\x21-\x7e]{16,512}$/.test(key)) throw Error('Missing or invalid key');
  const items = schedule();
  frozen('guided.txt');
  const planned = items.length * selected.length;
  async function send(body) {
    const response = await fetcher(api + (body ? 'chat/completions' : 'key'), {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(120_000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { http: response.status, data: response.status === 200 ? await response.json() : null };
  }
  let state;
  try { state = (await send()).data?.data; } catch { throw Error('Cannot check OpenRouter key'); }
  if (!Number.isFinite(state?.limit) || state.limit <= 0 || state.limit > budget ||
      state.limit_reset !== null || !Number.isFinite(state.limit_remaining) ||
      state.limit_remaining > state.limit) {
    throw Error('Requires a dedicated key capped within budget with no reset and sufficient credit');
  }
  // Local accounting and key balances can update at different times. Honor
  // the smaller allowance, charging previous groups against the shared cap.
  const ceiling = Math.floor(1e6 * (Math.min(state.limit_remaining,
    Math.min(budget, state.limit, 3.80) - priorUsd) - reserveUsd));
  if (ceiling < hold * selected.length) {
    throw Error('Requires a dedicated key capped within budget with no reset and sufficient credit');
  }
  const dest = join(folder, 'complete');
  mkdirSync(folder, { mode: 0o700 });
  mkdirSync(dest, { mode: 0o700 });
  function write(path, data) {
    writeFileSync(join(folder, path), JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  }
  write('plan.json', { version: '1.2.0', planned, budget, startedAt: new Date().toISOString(),
    models: selected, digests, maxTokens: 2048 });
  let stopped = false, held = 0, charged = 0, completed = 0;
  const costs = [];
  const progress = row => appendFileSync(join(folder, 'progress.jsonl'), JSON.stringify(row) + '\n', { mode: 0o600 });
  async function lane(model) {
    const rows = [];
    for (const item of items) {
      if (stopped || charged + held + hold > ceiling) { stopped = true; return; }
      const body = request(item, model);
      const meta = { model: model.key, id: item.id, prompt: item.prompt };
      held += hold;
      progress({ ...meta, state: 'start', at: new Date().toISOString() });
      const start = performance.now();
      let reply;
      try { reply = await send(body); } catch {
        stopped = true;
        progress({ ...meta, state: 'transport' });
        return;
      }
      const latencyMs = Math.round(performance.now() - start);
      held -= hold;
      const { http, data } = reply;
      const costUsd = replyMetrics(data?.usage ?? {}).costUsd;
      if (costUsd !== null) {
        costs.push(costUsd);
        charged += Math.ceil(costUsd * 1e6);
      }
      // An unavailable route has no model response. Let other lanes finish.
      // Do not change models, parameters, or the denominator of any reported row.
      if (http === 404 && !rows.length) {
        progress({ ...meta, state: 'unavailable', http });
        log('Unavailable ' + model.key + ' HTTP 404');
        return;
      }
      let result;
      try {
        if (http !== 200 || JSON.stringify(data).includes(key)) throw Error();
        result = record(data, item, model, latencyMs);
        if (JSON.stringify(result).includes(key)) throw Error();
      } catch {
        stopped = true;
        progress({ ...meta, state: 'failed', http, costUsd });
        log('Stopped ' + model.key + ' HTTP ' + http);
        return;
      }
      if (charged > ceiling || costUsd * 1e6 > hold) stopped = true;
      progress({ ...meta, state: 'saved', result });
      rows.push(JSON.stringify(result));
      completed++;
      if (completed % 24 === 0 || rows.length === 1) {
        log('Saved ' + completed + '/' + planned + ' USD ' + (charged / 1e6).toFixed(6) + ' rounded up');
      }
    }
    writeFileSync(join(dest, model.key + '.jsonl'), rows.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  }

  const lanes = await Promise.allSettled(selected.map(async model => {
    try { await lane(model); } catch { stopped = true; throw Error('Cannot record run'); }
  }));
  if (lanes.some(l => l.status === 'rejected')) throw Error('Collection interrupted');
  const summary = { planned, completed, stopped, finishedAt: new Date().toISOString(),
    reportedUsd: +costs.reduce((a, b) => a + b, 0).toFixed(12) };
  write('summary.json', summary);
  return summary;
}
