'use strict';

const get = id => document.getElementById(id);
const { cases, prompts, models } = JSON.parse(get('data').textContent);
const labels = { original: 'Original', guided: 'Guided' };
const verdict = { correct: 'Correct', false: 'False change', missed: 'Missed change', wrong: 'Wrong details', invalid: 'Invalid' };
const online = ['https:', 'http:'].includes(location.protocol);
const deepLink = new URLSearchParams(location.hash.slice(1));
let active = models.find(m => m.key === deepLink.get('model')) ?? models.find(m => m.key === 'grok') ?? models[0];
let promptKey = deepLink.get('prompt') === 'original' ? 'original' : 'guided';
let selected = cases.findIndex(c => c.id === deepLink.get('case'));
let visible = [];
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
const time = n => Number.isFinite(n) ? n + ' ms' : '—';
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

function accuracy(key, row) {
  const cell = node('td', '', 'score' + (key === promptKey ? ' active' : ''));
  const percent = Number((100 * row.correct / cases.length).toFixed(1)) + '%';
  cell.append(node('span', labels[key], 'mobile'), node('strong', percent),
    node('small', row.correct + '/' + cases.length));
  return cell;
}

function rowFor(model) {
  const focused = model === active;
  const tr = node('tr', '', focused ? 'selected' : '');
  const heading = node('th');
  heading.scope = 'row';
  const choose = node('button', model.name);
  choose.type = 'button';
  choose.title = model.id;
  choose.setAttribute('aria-controls', 'review');
  choose.setAttribute('aria-pressed', String(focused));
  heading.append(choose);
  const delta = model.guided.correct - model.original.correct;
  const deltaCell = node('td', '', 'delta');
  deltaCell.append(node('strong', (delta > 0 ? '+' : '') + delta, delta > 0 ? 'up' : delta < 0 ? 'down' : ''));
  const summary = model[promptKey];
  const marks = node('td');
  const strip = node('div', '', 'strip');
  strip.setAttribute('role', 'img');
  const errors = [];
  for (const [i, result] of summary.results.entries()) {
    const mark = node('i', '', result.type + (focused && selected === i ? ' current' : ''));
    mark.title = cases[i].id + ' · ' + verdict[result.type];
    if (!correct(result)) errors.push(mark.title);
    mark.indexInStrip = i;
    strip.append(mark);
  }
  strip.setAttribute('aria-label', errors.join(', ') || 'All correct');
  marks.append(strip);
  tr.append(heading, accuracy('original', model.original), accuracy('guided', model.guided), deltaCell, marks);
  function metric(title, value, style = '') {
    const cell = node('td', '', style);
    cell.append(node('span', title, 'mobile'), String(value));
    tr.append(cell);
  }
  for (const [field, title, tone] of [['falseChanges', 'False', 'false'], ['missedChanges', 'Missed', 'missed'],
    ['wrongDetails', 'Wrong', 'wrong'], ['invalid', 'Invalid', 'invalid']]) {
    metric(title, summary[field], summary[field] ? 'error ' + tone : '');
  }
  metric('Median', time(summary.medianLatencyMs));
  metric('Cost', cost(summary.costUsd, 5));
  tr.onclick = event => {
    active = model;
    if (Number.isInteger(event.target.indexInStrip)) {
      selected = event.target.indexInStrip;
      get('topic').value = '';
    }
    // Switching models keeps the case in view even if its outcome changes.
    refresh('all');
    if (event.detail === 0) get('model').focus();
    if (window.matchMedia('(max-width: 960px)').matches) get('review').scrollIntoView({ block: 'start' });
  };
  return tr;
}

function answer(title, changes, expected, result) {
  const box = node('section');
  const heading = node('h3', title);
  box.append(heading);
  if (result) {
    heading.append(node('span', verdict[result.type], 'tag ' + result.type));
    heading.append(node('small', time(result.latencyMs) + ' · ' + cost(result.costUsd, 7)));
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
  return box;
}

function showCase(index) {
  selected = index;
  get('rows').replaceChildren(...models.map(rowFor));
  get('pick').value = String(index);
  get('count').textContent = (visible.indexOf(index) + 1) + ' of ' + visible.length;
  const item = cases[index];
  const notices = node('div', '', 'notices');
  const top = node('h3', 'Original notice');
  top.append(node('span', item.category, 'topic'));
  notices.append(top, node('p', item.before), node('h3', 'Update'), node('p', item.after),
    node('h3', 'Why this decision?', 'rationale'), node('p', item.reason));
  const answers = node('div', '', 'answers');
  answers.append(answer('Expected', item.expected));
  const announcement = [item.id, item.category];
  if (active) {
    announcement.push(active.name);
    for (const [key, label] of Object.entries(labels)) {
      const result = active[key].results[index];
      answers.append(answer(label, result.changes, item.expected, result));
      announcement.push(label + ' ' + verdict[result.type]);
    }
  }
  get('details').replaceChildren(notices, answers);
  get('announce').textContent = announcement.join('. ');
  // A fragment identifies the evidence alone, without a server or local storage.
  if (online && active) {
    const link = new URLSearchParams({ model: active.key, case: item.id, prompt: promptKey });
    history.replaceState(null, '', '#' + link);
  }
}

function refresh(filter = get('filter').value || 'all') {
  for (const key of Object.keys(labels)) get(key).setAttribute('aria-pressed', String(key === promptKey));
  get('strip-title').textContent = labels[promptKey] + ' · ' + cases.length + ' cases';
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
else get('archive').href = 'https://atlasoffline.github.io/reschedulebench/v1.1.html';
get('summary').textContent = cases.length + ' fictional notice pairs · Two prompts' +
  (models.length ? ' · ' + models.length + (models.length === 1 ? ' model' : ' models') : '') +
  ' · Exact date, time and venue';
get('waiting').hidden = !!models.length;
for (const id of ['scores', 'toggle', 'hint', 'legend', 'model', 'filter', 'balance']) get(id).hidden = !models.length;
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
for (const key of Object.keys(labels)) get(key).onclick = () => { promptKey = key; refresh(); };
get('model').onchange = () => { active = models.find(m => m.key === get('model').value); refresh('all'); };
get('topic').onchange = () => refresh('all');
get('filter').onchange = () => refresh();
get('pick').onchange = () => showCase(Number(get('pick').value));
get('prev').onclick = () => showCase(visible[(visible.indexOf(selected) + visible.length - 1) % visible.length]);
get('next').onclick = () => showCase(visible[(visible.indexOf(selected) + 1) % visible.length]);
if (active && selected < 0) {
  selected = all.find(i => matches('fixed', i) || matches('regressed', i))
    ?? all.find(i => matches('failed', i)) ?? 0;
}
refresh('all');
