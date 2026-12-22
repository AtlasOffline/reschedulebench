import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkPrediction, repeatedField } from '../scoring.mjs';

// Fail before collection if the original inputs drift. Answer keys are never
// read here. All five files are part of the public benchmark.
function frozen(path, digest) {
  const text = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  if (hash('sha256', text) !== digest) throw new Error('Benchmark input changed: ' + path);
  return text.trim();
}

const original = frozen('protocol/prompt.txt',
  'e5ec98cc9401a57cb64490d5bfaeaec7409b549842c3a26f58c15acfcbbba146');
const clarified = frozen('follow-up/clarified.txt',
  'c370e6a2a9dbd2a882d964b5d5593e1196a4c645730f55136e010d7005ce159a');
const schema = frozen('protocol/response-schema.json',
  '45c4a3f1509ba13ed71016d2d9439ece7411ce45304fe69282f26fb686848cee');

export function plan() {
  const main = frozen('notices.jsonl',
    '1d18a33ed1886cd55a780e072ee8ed2796887743ff034fa37821685f369fa4c8');
  const virtual = frozen('follow-up/virtual/notices.jsonl',
    '2d38a2b56c79d4ea1db6d95691262e4e0064565deb2d99aae9d47a5884cc7b6b');
  const rows = main.split('\n').map(line => ({ suite: 'main', ...JSON.parse(line) }));
  // Preserve the paired study's counterbalanced order. The two later case 41
  // diagnostics were never scored and have no place in the collection plan.
  for (const [index, line] of virtual.split('\n').entries()) {
    const notice = JSON.parse(line);
    const order = index % 2 ? ['clarified', 'original'] : ['original', 'clarified'];
    for (const suite of order) rows.push({ suite, ...notice });
  }
  return rows;
}

export function requestFor({ suite, before, after }, model) {
  if (!['main', 'original', 'clarified'].includes(suite) ||
      ![before, after, model.id].every(value => typeof value === 'string' && value.trim()) ||
      ![0, null].includes(model.temperature)) throw new Error('Invalid benchmark request');
  return {
    model: model.id,
    ...(model.temperature === null ? {} : { temperature: 0 }),
    max_tokens: 2048,
    stream: false,
    provider: { require_parameters: true, data_collection: 'deny' },
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'schedule', strict: true, schema: JSON.parse(schema) },
    },
    messages: [
      { role: 'system', content: suite === 'clarified' ? clarified : original },
      { role: 'user', content: JSON.stringify({ before, after }) },
    ],
  };
}

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const finished = new Set(['stop', 'completed', 'end_turn', 'stop_sequence', 'finish_reason_stop']);

export function providerLabel(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 .()+_-]{0,59}$/.test(value) ||
      /\b(?:bearer|sk-|gh[pousr]_|github_pat_)/i.test(value)) return 'unreported';
  return value;
}

export function replyMetrics(usage = {}) {
  return {
    costUsd: Number.isFinite(usage.cost) && usage.cost >= 0 ? usage.cost : null,
    promptTokens: count(usage.prompt_tokens),
    completionTokens: count(usage.completion_tokens),
    reasoningTokens: count(usage.completion_tokens_details?.reasoning_tokens),
    cachedTokens: count(usage.prompt_tokens_details?.cached_tokens),
  };
}

export function parseReply(data, item, model) {
  // No HTTP headers, raw output, generation IDs or reasoning should survive
  // either the success or failure path. Never convert an error into changes: [].
  const choice = Array.isArray(data?.choices) && data.choices.length === 1 ? data.choices[0] : null;
  const native = choice?.native_finish_reason;
  const message = choice?.message;
  const allowed = data?.model === model.id ||
    (Array.isArray(model.returnedIds) && model.returnedIds.includes(data?.model));
  if (!allowed || typeof data?.model !== 'string' || data.error || choice?.error ||
      choice?.finish_reason !== 'stop' ||
      (native != null && (typeof native !== 'string' || !finished.has(native.toLowerCase()))) ||
      message?.refusal || message?.tool_calls?.length || message?.function_call ||
      typeof message?.content !== 'string') throw new Error('Incomplete or unexpected model reply');

  let result;
  try {
    result = JSON.parse(message.content);
  } catch {
    throw new Error('Invalid JSON prediction');
  }
  if (!result || !Object.hasOwn(result, 'changes') || Object.keys(result).length !== 1 ||
      repeatedField(message.content) || checkPrediction({ id: item.id, changes: result.changes })) {
    throw new Error('Invalid schedule prediction');
  }

  const usage = data.usage ?? {};
  return {
    changes: result.changes,
    provider: providerLabel(data.provider),
    returnedModel: data.model,
    usage: replyMetrics(usage),
  };
}
