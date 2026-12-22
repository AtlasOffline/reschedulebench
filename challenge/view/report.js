'use strict';

const get = id => document.getElementById(id);
const { cases, prompts, models } = JSON.parse(get('data').textContent);
const labels = { original: 'Original', guided: 'Guided' };
const verdict = { correct: 'Correct', false: 'False change', missed: 'Missed change', wrong: 'Wrong details', invalid: 'Invalid' };
const online = ['https:', 'http:'].includes(location.protocol);

let active;
let promptKey;
let selected;
let visible = [];
const total = cases.length;
const defaultModel = models.find(m => m.key === 'grok') ?? models[0];
const example = cases.findIndex(c => c.id === 'hard-18');
const all = cases.map((_, index) => index);
const correct = result => result.type === 'correct';
const filters = {
  all: ['All outcomes', () => true],
  fixed: ['Fixed with Guided', (a, b) => !correct(a) && correct(b)],
  regressed: ['Regressions', (a, b) => correct(a) && !correct(b)],
  stable: ['Both correct', (a, b) => correct(a) && correct(b)],
  failed: ['Both incorrect', (a, b) => !correct(a) && !correct(b)],
  changed: ['Changed answers', (a, b) => a.changes && b.changes &&
    JSON.stringify(a.changes) !== JSON.stringify(b.changes)],
  original: ['Original errors', a => !correct(a)],
  guided: ['Guided errors', (_, b) => !correct(b)],
  invalid: ['Invalid replies', (a, b) => a.type === 'invalid' || b.type === 'invalid'],
};
const matches = (key, i) => filters[key][1](active?.original.results[i], active?.guided.results[i]);
const time = n => !Number.isFinite(n) ? '—' : n >= 1000 ? (n / 1000) + ' s' : n + ' ms';
const cost = (n, places) => Number.isFinite(n) ? '$' + n.toFixed(places) : '—';

function node(tag, text = '', style = '') {
  const el = document.createElement(tag);
  el.className = style;
  el.textContent = text;
  return el;
}

function option(value, label) {
  const el = node('option', label);
  el.value = value;
  return el;
}

function answer(title, changes, expected, result, showUsage = false) {
  const box = node('section');
  const heading = node('h3', title);
  box.append(heading);
  if (result) {
    heading.append(node('span', verdict[result.type], 'tag ' + result.type));
  }
  if (changes === null) {
    box.append(node('span', { truncated: 'Truncated response', refusal: 'Refusal' }[result.status] ??
      'Unusable response'));
  } else if (!changes.length) {
    box.append(node('code', '[]'), ' No replacement');
  } else {
    const schedule = node('div', '', 'schedule');
    for (const field of ['date', 'time', 'location']) {
      const value = changes[0][field];
      const differs = expected?.length && value !== expected[0][field];
      const detail = node(differs ? 'mark' : 'span', value);
      if (differs) detail.prepend(node('span', 'Incorrect ' + field + ' ', 'sr'));
      schedule.append(detail);
    }
    box.append(schedule);
  }
  if (result) box.append(node('small', time(result.latencyMs) + ' · ' + cost(result.costUsd, 7)));
  if (showUsage && result && Number.isFinite(result.completionTokens)) {
    const above = result.completionTokens > 2048;
    const usage = node('details', '', above ? 'usage above' : 'usage');
    const label = result.completionTokens.toLocaleString('en-US') + ' completion tokens';
    usage.append(node('summary', label + (above ? ' · Above 2,048 requested' : '')));
    const num = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
    usage.append(node('p', [result.provider, num(result.promptTokens) + ' input',
      num(result.cachedTokens) + ' cached', num(result.reasoningTokens) + ' reasoning'].join(' · ')));
    box.append(usage);
  }
  return box;
}

function describeCase() {
  const item = cases[selected];
  get('summary').textContent = [active?.name, item.id, item.category].filter(Boolean).join(' · ');
}

function showCase(index) {
  selected = index;
  get('pick').value = String(index);
  get('count').textContent = (visible.indexOf(index) + 1) + ' of ' + visible.length;
  const item = cases[index];
  const notices = node('div', '', 'notices');
  const text = (title, value, highlight) => {
    const part = node('section');
    const heading = node('h3', title);
    const body = node('p');
    const pos = item.id === 'hard-18' ? value.indexOf(highlight) : -1;
    if (pos < 0) body.textContent = value;
    else body.append(value.slice(0, pos), node('mark', highlight, 'clue'), value.slice(pos + highlight.length));
    part.append(heading, body);
    return part;
  };
  notices.append(text('Original notice', item.before, 'day/month/year'),
    text('Update', item.after, '08/09/2037'));
  const expected = answer('Expected', item.expected);
  expected.className = 'expected';
  expected.append(node('p', item.reason));
  const answers = node('div', '', 'answers');
  const announcement = [item.id, item.category];
  if (page === 'review') describeCase();
  if (active) {
    announcement.push(active.name);
    for (const [key, label] of Object.entries(labels)) {
      const result = active[key].results[index];
      answers.append(answer(label + ' prompt', result.changes, item.expected, result, true));
      announcement.push(label + ' ' + verdict[result.type]);
    }
  }
  get('details').replaceChildren(notices, expected, answers);
  get('across').hidden = models.length < 2;
  if (models.length > 1) {
    const totals = { original: 0, guided: 0 };
    get('across-heading').textContent = 'Compare all ' + models.length + ' models on ' + item.id;
    get('across-list').replaceChildren(...models.map(model => {
      const row = node('div', '', 'comparison');
      row.append(node('strong', model.name));
      for (const [key, label] of Object.entries(labels)) {
        const result = model[key].results[index];
        if (correct(result)) totals[key]++;
        row.append(answer(label, result.changes, item.expected, result));
      }
      return row;
    }));
    get('across-score').textContent = 'Correct · Original ' + totals.original + '/' + models.length
      + ' → Guided ' + totals.guided + '/' + models.length;
  }
  get('announce').textContent = announcement.join('. ');
  if (page === 'review') saveLink();
}

function refresh(filter = get('filter').value || 'all') {
  const topic = get('topic').value;
  const pool = all.filter(i => !topic || cases[i].category === topic);
  const groups = {};
  if (active) {
    get('model').value = active.key;
    get('filter').replaceChildren(...Object.entries(filters).map(([key, [label]]) => {
      groups[key] = pool.filter(i => matches(key, i));
      const item = option(key, label + ' (' + groups[key].length + ')');
      item.disabled = !groups[key].length;
      return item;
    }));
    get('filter').value = groups[filter]?.length ? filter : 'all';
    const score = key => (pool.length - groups[key].length) + '/' + pool.length;
    get('topic-score').textContent = 'Original ' + score('original') + ' → Guided ' + score('guided');
    get('topic-score').title = 'Exact matches across ' + (topic || 'all topics') + ' before filtering by outcome';
    get('balance').replaceChildren(...[['stable', 'correct on both'], ['fixed', 'fixed'],
      ['regressed', 'regressed'], ['failed', 'incorrect on both']].map(([key, label]) => {
      const link = node('button', groups[key].length + ' ' + label, key);
      link.disabled = !groups[key].length;
      link.setAttribute('aria-pressed', String(get('filter').value === key));
      link.onclick = () => { refresh(get('filter').value === key ? 'all' : key); get('filter').focus(); };
      return link;
    }));
  }
  visible = active ? groups[get('filter').value] : pool;
  get('pick').replaceChildren(...visible.map(i => option(String(i), cases[i].id)));
  get('prev').disabled = get('next').disabled = visible.length === 1;
  showCase(visible.includes(selected) ? selected : visible[0]);
}

get('download').hidden = !online;
if (online) get('download').href = location.pathname;
else get('archive').title = 'Requires v1.1.html in the same folder for offline access';
get('waiting').hidden = !!models.length;
for (const id of ['scores', 'hint', 'legend', 'tab-overview', 'tab-matrix', 'tab-analysis', 'model', 'filter', 'balance', 'topic-score']) {
  get(id).hidden = !models.length;
}
for (const model of models) {
  get('model').append(option(model.key, model.name));
  get('model-ids').append(node('li', model.id));
}
get('topic').append(option('', 'All topics'));
for (const topic of new Set(cases.map(c => c.category))) get('topic').append(option(topic, topic));
const baseline = prompts.original.split(/\r?\n/);
get('baseline').textContent = prompts.original;
for (const line of prompts.guided.split(/\r?\n/)) {
  get('revised').append(node(baseline.includes(line) ? 'span' : 'mark', line), '\n');
}
get('method').onclick = () => get('guide').showModal();
get('prompts').onclick = () => get('prompt-dialog').showModal();
get('model').onchange = () => { active = models.find(m => m.key === get('model').value); refresh('all'); };
get('topic').onchange = () => refresh('all');
get('filter').onchange = () => refresh();
get('pick').onchange = () => showCase(Number(get('pick').value));
get('prev').onclick = () => showCase(visible[(visible.indexOf(selected) + visible.length - 1) % visible.length]);
get('next').onclick = () => showCase(visible[(visible.indexOf(selected) + 1) % visible.length]);
