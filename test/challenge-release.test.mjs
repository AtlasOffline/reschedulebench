import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { models } from '../challenge/models.mjs';
import { schedule } from '../challenge/collect.mjs';
import { markdown, report } from '../challenge/report.mjs';
import { render } from '../challenge/view.mjs';

const file = name => new URL('../' + name, import.meta.url);
const text = name => readFileSync(file(name), 'utf8');
const evidence = key => text('challenge/results/' + key + '.jsonl');
const records = key => evidence(key).trimEnd().split('\n').map(JSON.parse);
const readme = text('README.md');
const price = number => Math.round(number * 1e12);

test('release preserves the frozen challenge inputs and paired evidence for every model', () => {
  assert.equal(hash('sha256', text('challenge/expected.jsonl')),
    'a6c76abc2d9debe40c163391f0117876cac28f0d7d3c1cca40847db128f79a60');
  assert.equal(hash('sha256', text('challenge/notes.jsonl')),
    '4bac2c53ecd28f1b7e69d0db256e250a1cbd5ed2e88a42504a3ebfbbfe1bee6c');
  const keys = models.map(m => m.key);
  assert.deepEqual(keys, ['grok','mini','nano','gemini','llama','qwen9','qwen35','claude','mistral','deepseek']);
  assert.deepEqual(readdirSync(file('challenge/results')).sort(), keys.map(k => k + '.jsonl').sort());
  assert.equal(hash('sha256', keys.map(evidence).join('')), 'd5dcf975a0cb1ace7974b614abab47bd5b0459b61f1925435cb90fef046e7210');
  const index = ({id, prompt}) => id + '/' + prompt;
  const order = schedule().map(index);
  for (const key of keys) {
    assert.deepEqual(records(key).map(index), order);
    assert.doesNotMatch(evidence(key),
      /\b(?:sk-|gh[pousr]_|github_pat_|bearer\b|authorization\b|gen-\d+|api[_-]?key\b)|[A-Z]:\\\\|@/i);
  }
});

test('recount each first answer and its bill independently of the comparison code', () => {
  const data = report();
  assert.equal(data.models.length, models.length);
  const key = new Map(text('challenge/expected.jsonl').trim().split('\n').map(JSON.parse)
    .map(({id,changes}) => [id,changes]));
  let total = 0;
  for (const model of data.models) {
    const calls = records(model.key);
    for (const prompt of ['original','guided']) {
      const rows = calls.filter(row => row.prompt === prompt);
      const expected = model[prompt];
      const sort = rows.map(r => r.latencyMs).sort((a,b) => a-b);
      assert.equal(sort.length, 48);
      assert.equal((sort[23] + sort[24]) / 2, expected.medianLatencyMs);
      const subtotal = rows.reduce((sum,r) => sum + price(r.costUsd), 0);
      assert.equal(subtotal, price(expected.costUsd));
      total += subtotal;
      const tally = { correct:0, falseChanges:0, missedChanges:0, wrongDetails:0, invalid:0 };
      for (const r of rows) {
        const want = key.get(r.id);
        if (r.status !== 'accepted') {
          assert.equal(r.changes, null);
          tally.invalid++;
        } else if (isDeepStrictEqual(r.changes, want)) tally.correct++;
        else if (want.length === 0) tally.falseChanges++;
        else if (r.changes.length === 0) tally.missedChanges++;
        else tally.wrongDetails++;
      }
      for (const [type, n] of Object.entries(tally)) assert.equal(n, expected[type]);
    }
    const {name, original:a, guided:b, paired} = model;
    const cells = [name, a.correct+'/48', b.correct+'/48', paired.improved.length,
      paired.regressed.length, b.medianLatencyMs+' ms', '$'+b.costUsd.toFixed(5)];
    assert.ok(readme.includes('| '+cells.join(' | ')+' |'), name+' table drift');
  }
  assert.equal(total, 1153946429520);
  assert.ok(total <= price(4));
});

test('every report in the review build can be regenerated from saved records', () => {
  const data = report();
  assert.equal(data.version, JSON.parse(text('package.json')).version);
  assert.equal(data.version, '1.2.0');
  assert.equal(text('docs/report.html'), render(data));
  assert.equal(text('challenge/RESULTS.md'), markdown(data));
  assert.match(text('docs/index.html'), /href="\.\/report.html"/);
  assert.ok(readme.includes('docs/report.html'));
  assert.ok(readme.includes('docs/v1.1.html'));
});

test('the date-convention example and the guided tie agree with the paired case data', () => {
  const { models } = report();
  const perfect = prompt => models.filter(m => m[prompt].correct === 48).map(m => m.key);
  assert.deepEqual(perfect('original'), ['claude']);
  assert.deepEqual(perfect('guided'), ['grok', 'claude', 'mistral']);
  const flips = key => models.filter(m => m.paired[key].includes('hard-18')).map(m => m.key);
  assert.deepEqual(flips('improved'), ['grok', 'llama']);
  assert.deepEqual(flips('regressed'), ['gemini', 'qwen35']);
  const grok = models.find(m => m.key === 'grok');
  assert.deepEqual(grok.paired.improved, ['hard-18']);
  assert.equal(grok.original.falseChanges + grok.guided.falseChanges, 0);
  const one = grok.guided.results.find(r => r.id === 'hard-18');
  assert.deepEqual([one.completionTokens, one.reasoningTokens, one.latencyMs], [3577, 3549, 62725]);
  assert.deepEqual(one.changes, [{ date: '2037-09-08', time: '09:15', location: 'Oyster House' }]);
});

test('the common 39-case subset removes each over-request pair from every model', () => {
  const all = models.flatMap(m => records(m.key));
  const over = all.filter(r => r.completionTokens > 2048);
  assert.equal(over.length, 12);
  assert.ok(over.every(r => r.returnedModel === 'x-ai/grok-4.7' && r.status === 'accepted'));
  assert.ok(over.every(r => [27, 28].includes(r.completionTokens - r.reasoningTokens)));
  const excluded = new Set(over.map(r => r.id));
  assert.equal(excluded.size, 9);
  const common = report().models.filter(m => ['original', 'guided'].every(p =>
    m[p].results.filter(r => !excluded.has(r.id) && r.type === 'correct').length === 39));
  assert.deepEqual(common.map(m => m.key), ['grok', 'claude', 'mistral', 'deepseek']);
  assert.equal(all.filter(r => r.status === 'invalid').length, 15);
  assert.equal(all.filter(r => r.status === 'truncated').length, 2);
});
