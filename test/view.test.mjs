import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { renderHtml } from '../eval/view.mjs';
import { comparison } from '../eval/report.mjs';

function fixture() {
  const models = ['one', 'two', 'three'].map(key => ({ key, name: key, id: 'fixture/' + key }));
  const complete = {
    key: 'one', status: 'complete', correct: 1, falseChanges: 0, missedChanges: 0, wrongDetails: 0,
    medianLatencyMs: null, costUsd: 0, errors: [],
  };
  const waiting = [{ key: 'two', status: 'incomplete' }, { key: 'three', status: 'pending' }];
  const suites = ['main', 'original', 'clarified'].map(key => ({
    key, title: key, count: 1, rows: [complete, ...waiting],
    cases: [{ id: 'nb-01', before: 'Old meeting', after: 'Update', expected: [], actual: { one: [] } }],
  }));
  return { version: 'test', models, suites };
}

function embedded(html) {
  return html.match(/<script type="application\/json" id="data">([\s\S]+?)<\/script>/)[1];
}

test('portable report embeds its styles and script without remote resources', () => {
  const html = renderHtml(fixture());
  assert.match(html, /Content-Security-Policy.*default-src 'none'/);
  assert.match(html, /<style>[\s\S]*@media[\s\S]*<\/style>/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tabpanel"/);
  assert.doesNotMatch(html, /https?:\/\/|\bsrc\s*=|@import|\b(?:fetch|WebSocket|XMLHttpRequest)\b/i);
});

test('report preserves literal notice text but excludes private fields at every level', () => {
  const input = fixture();
  const marker = 'collector-only-field';
  const literal = 'Room "A" & </ScRiPt><b>Hall</b> — résumé';
  const answer = { date: '2034-06-01', time: '09:00', location: literal };
  const error = { id: 'nb-01', before: 'Open meeting', after: literal, expected: [answer], actual: [] };
  const row = input.suites[0].rows[0];
  Object.assign(row, { correct: 0, missedChanges: 1, errors: [error] });
  input.suites[0].cases[0] = { ...error, actual: { one: [], private: marker } };
  for (const object of [input, input.models[0], input.suites[0], input.suites[0].cases[0], row, error, answer]) {
    object.private = marker;
  }
  const html = renderHtml(input);
  assert.ok(!html.includes(marker));
  assert.equal(html.match(/<\/script>/gi).length, 2);
  assert.doesNotMatch(embedded(html), /</);
  const saved = JSON.parse(embedded(html)).suites[0].rows[0].errors[0];
  assert.equal(saved.after, literal);
  assert.equal(saved.expected[0].location, literal);
  assert.deepEqual(saved.actual, []);
});

// Minimal controls for exercising the embedded script without a browser or npm.
function openReport(html, location) {
  function element() {
    return {
      children: [], classList: { toggle() {}, add() {}, remove() {} },
      append(...nodes) { this.children.push(...nodes); },
      prepend(...nodes) { this.children.unshift(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute(key, value) { this[key] = value; },
      querySelector(query) { return query === 'button' ? this.children[0].children[0] : null; },
      querySelectorAll() { return []; },
      addEventListener(name, handler) { this['on' + name] = handler; },
    };
  }
  const controls = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, element()]));
  controls.data.textContent = embedded(html);
  const document = { createElement: element, getElementById: id => controls[id], querySelector: element };
  const window = { matchMedia: () => ({ matches: false }) };
  runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1], { document, window, location }, { timeout: 1000 });
  return controls;
}

test('hosted report downloads its own path and the saved file never needs the host', () => {
  const html = renderHtml(fixture());
  const pathname = '/project/report.html';
  const live = openReport(html, { protocol: 'https:', pathname });
  assert.equal(live.download.hidden, false);
  assert.equal(live.download.href, pathname);
  assert.equal(live.offline.hidden, true);
  const file = openReport(html, { protocol: 'file:' });
  assert.equal(file.download.hidden, true);
  assert.equal(file.offline.hidden, false);
});

test('tabs separate the suites and withhold scores for pending or incomplete models', () => {
  const input = fixture();
  input.suites[1].rows = input.suites[1].rows.slice(1);
  const controls = openReport(renderHtml(input));
  const tabs = controls.tabs.children;
  assert.deepEqual(tabs.map(tab => tab.textContent), ['Main set', 'Original', 'Clarified']);
  assert.equal(controls.rows.children.length, 1);
  const cells = controls.rows.children[0].children;
  assert.equal(cells[1].children[0].textContent, '100%');
  assert.equal(cells.at(-2).textContent, '—');
  assert.match(cells.at(-1).textContent, /^\$0\.0+$/);
  assert.deepEqual(controls.unscored.children.map(line => line.children.map(node => node.textContent)),
    [['Incomplete', 'two'], ['Pending', 'three']]);
  tabs[1].onclick();
  assert.equal(controls.rows.children.length, 0);
  assert.equal(controls.review.hidden, true);
  tabs[2].onclick();
  assert.equal(controls.review.hidden, false);
  assert.equal(controls.results['aria-labelledby'], tabs[2].id);
  assert.equal(tabs[2]['aria-selected'], 'true');
});

test('case review retains the same hearing across models and prompt tabs', () => {
  const data = comparison();
  const ui = openReport(renderHtml(data));
  const current = () => ui.pick.children[Number(ui.pick.value)].textContent;
  const select = (key, target = {}) => ui.rows.children[data.models.findIndex(m => m.key === key)].onclick({ target });
  const result = () => ui.selection.children[1].textContent;
  assert.equal(current(), 'nb-41');
  assert.equal(result(), 'Missed change');
  assert.equal(ui.rule.hidden, true);
  select('claude');
  assert.equal(current(), 'nb-41');
  assert.equal(result(), 'Correct');
  ui.tabs.children[1].onclick();
  select('gpt', { caseNumber: 5 });
  assert.equal(current(), 'vm-06');
  assert.equal(result(), 'Missed change');
  assert.equal(ui.rule.hidden, false);
  assert.match(ui['rule-label'].textContent, /clarified prompt/);
  const output = () => ui.details.children[1].children;
  assert.equal(output().length, 3);
  assert.equal(output()[1].className, 'chosen');
  assert.equal(output()[1].children[0].children[0].textContent, 'Missed change');
  assert.equal(output()[2].children[0].children[0].textContent, 'Correct');
  assert.equal(output()[1].children[1].textContent, '[]');
  assert.match(ui.clarification.textContent, /A named virtual room counts/);
  ui.tabs.children[2].onclick();
  assert.equal(current(), 'vm-06');
  assert.equal(result(), 'Correct');
  assert.match(ui['rule-label'].textContent, /Added/);
  assert.equal(output()[2].className, 'chosen');
  assert.equal(output()[2].children[1].children[2].textContent, 'Rowan Room');
  ui.tabs.children[1].onclick();
  select('grok');
  ui.jump.onclick();
  assert.equal(current(), 'vm-11');
  ui.pick.onchange({ target: { value: '17' } });
  ui.next.onclick();
  assert.equal(current(), 'vm-01');
  ui.prev.onclick();
  assert.equal(current(), 'vm-18');
});
