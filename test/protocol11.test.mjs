import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import test from 'node:test';
import { parseReply, plan, requestFor } from '../eval/protocol.mjs';

const model = { id: 'fixture/text', temperature: 0 };
const first = plan()[0];
const schedule = { date: '2031-04-10', time: '19:15', location: 'Wick Hall' };
const reply = (content = '{"changes":[]}') => ({
  model: model.id,
  provider: 'Test Provider',
  choices: [{ finish_reason: 'stop', message: { content } }],
});

test('86 requests preserve the historical bodies and order without repeat diagnostics', () => {
  const items = plan();
  assert.equal(items.length, 86);
  assert.equal(new Set(items.map(item => item.suite + '/' + item.id)).size, 86);
  const baseline = { id: 'x-ai/grok-4.7', temperature: 0 };
  const main = items.slice(0, 50).map(item => {
    assert.equal(item.suite, 'main');
    return { id: item.id, body: requestFor(item, baseline) };
  });
  const paired = items.slice(50).map(item => ({
    id: item.id, arm: item.suite, body: requestFor(item, baseline),
  }));
  assert.equal(hash('sha256', JSON.stringify(main)),
    '93d1a110e1f044662b7a8a032ac26ae45dabf8847717113f9878d1b669d6c104');
  assert.equal(hash('sha256', JSON.stringify(paired)),
    '27fc134100bac7b0e5ca3bf7f7ab026874192fc8f4964958c428ea9c3072a871');
  for (let n = 0; n < 18; n++) {
    const group = paired.slice(n * 2, n * 2 + 2);
    const id = 'vm-' + String(n + 1).padStart(2, '0');
    assert.deepEqual(group.map(row => row.id), [id, id]);
    assert.deepEqual(group.map(row => row.arm), n % 2 ? ['clarified', 'original'] : ['original', 'clarified']);
  }
});

test('model changes and omission of unsupported temperature preserve all other parameters', () => {
  for (const item of plan()) {
    const standard = requestFor({ ...item, expected: 'hidden', unrelated: true }, model);
    assert.equal(standard.messages.length, 2);
    assert.deepEqual(JSON.parse(standard.messages[1].content), { before: item.before, after: item.after });
    assert.equal(standard.temperature, 0);
    delete standard.temperature;
    const other = { id: 'fixture/alternative', temperature: null };
    assert.deepEqual(requestFor(item, other), { ...standard, model: other.id });
  }
  assert.throws(() => requestFor(first, { ...model, temperature: 0.25 }));
  assert.throws(() => requestFor({ ...first, suite: 'typo' }, model));
  const modified = requestFor(first, model);
  modified.response_format.json_schema.schema.required = [];
  assert.deepEqual(requestFor(first, model).response_format.json_schema.schema.required, ['changes']);
});

test('an explicit empty result is valid even when no usage was reported', () => {
  assert.deepEqual(parseReply(reply(), first, model), {
    changes: [], provider: 'Test Provider', returnedModel: model.id,
    usage: { costUsd: null, promptTokens: null, completionTokens: null, reasoningTokens: null, cachedTokens: null },
  });
});

test('only structured answers and selected metrics survive a complete response', () => {
  const data = reply(JSON.stringify({ changes: [schedule] }));
  data.id = 'ignored';
  data.choices[0].message.reasoning = 'ignored';
  data.usage = {
    cost: 0.0008, prompt_tokens: 150, completion_tokens: 20,
    completion_tokens_details: { reasoning_tokens: 0 }, prompt_tokens_details: { cached_tokens: 53 },
  };
  for (const native of ['completed', 'end_turn', 'STOP', 'stop', 'FINISH_REASON_STOP']) {
    data.choices[0].native_finish_reason = native;
    assert.deepEqual(parseReply(data, first, model), {
      changes: [schedule], provider: data.provider, returnedModel: model.id,
      usage: { costUsd: 0.0008, promptTokens: 150, completionTokens: 20, reasoningTokens: 0, cachedTokens: 53 },
    });
  }
});

test('only an explicitly approved canonical model ID can differ from the requested model', () => {
  const data = { ...reply(), model: 'fixture/text-2026-01-01' };
  assert.throws(() => parseReply(data, first, model));
  assert.throws(() => parseReply(data, first, { ...model, returnedIds: [model.id] }));
  const result = parseReply(data, first, { ...model, returnedIds: [data.model] });
  assert.equal(result.returnedModel, data.model);
});

test('refusals, tool calls, partial replies and errors never become abstentions', () => {
  const choice = reply().choices[0];
  for (const bad of [
    null, {}, { ...reply(), error: { message: 'private' } },
    { ...reply(), choices: [] }, { ...reply(), choices: [choice, choice] },
    ...[
      { finish_reason: 'length' }, { finish_reason: 'content_filter' }, { finish_reason: null },
      { native_finish_reason: 'MAX_TOKENS' }, { native_finish_reason: 'length' },
      { error: 'private' }, { message: { ...choice.message, refusal: 'private' } },
      { message: { ...choice.message, tool_calls: [{}] } },
    ].map(patch => ({ ...reply(), choices: [{ ...choice, ...patch }] })),
  ]) {
    assert.throws(() => parseReply(bad, first, model), { message: 'Incomplete or unexpected model reply' });
  }
});

test('shape, calendar, cardinality and escaped duplicate keys are enforced without echoing output', () => {
  const one = JSON.stringify({ changes: [schedule] });
  for (const raw of [
    '', 'private', 'null', '[]', '{}', '{"id":"nb-01","changes":[]}', '{"changes":null}',
    '{"changes":[],"cha\\u006eges":[]}', one.replace('"time":', '"time":"08:00","ti\\u006de":'),
    one.replace('2031-04-10', '2031-02-29'), one.replace('19:15', '25:15'),
    one.replace('Wick Hall', ' Wick Hall'), JSON.stringify({ changes: [schedule, schedule] }),
  ]) {
    assert.throws(() => parseReply(reply(raw), first, model), /^Error: Invalid (JSON|schedule) prediction$/);
  }
});

test('unusable metrics remain unknown and unsafe provider labels are discarded', () => {
  const data = reply();
  data.usage = { cost: -1, prompt_tokens: -1, completion_tokens: 3.2 };
  for (const provider of [undefined, 'line\nbreak', 'Bearer secret', 'https://example.invalid', 'x'.repeat(128)]) {
    const row = parseReply({ ...data, provider }, first, model);
    assert.equal(row.provider, 'unreported');
    assert.deepEqual(Object.values(row.usage), [null, null, null, null, null]);
  }
});
