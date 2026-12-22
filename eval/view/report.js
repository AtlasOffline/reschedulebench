'use strict';

const byId = id => document.getElementById(id);
const { version, models, suites, clarification } = JSON.parse(byId('data').textContent);
const names = new Map(models.map(model => [model.key, model.name]));
const tabs = [];
const labels = { main: 'Main set', original: 'Original', clarified: 'Clarified' };
const kinds = { correct: 'Correct', false: 'False change', missed: 'Missed change', wrong: 'Wrong details' };
let suite, active, caseIndex;

function element(tag, value = '', style = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = style;
  return node;
}

function kind(error) {
  if (!error.expected.length) return 'false';
  if (!error.actual.length) return 'missed';
  return 'wrong';
}

function schedule(label, answer, compare) {
  const section = element('section');
  section.append(element('h3', label));
  if (!answer.length) {
    section.append(element('code', '[]'), ' No replacement');
  } else {
    const metadata = element('div', '', 'schedule');
    for (const field of ['date', 'time', 'location']) {
      const value = answer[0][field];
      const differs = compare?.length && value !== compare[0][field];
      const detail = element(differs ? 'mark' : 'span', value);
      if (differs) detail.prepend(element('span', 'Incorrect ' + field + ' ', 'sr'));
      metadata.append(detail);
    }
    section.append(metadata);
  }
  return section;
}

function showCase(index) {
  caseIndex = index;
  const item = suite.cases[index];
  const title = names.get(active.key);
  const error = active.errors.find(e => e.id === item.id);
  const type = error ? kind(error) : 'correct';
  byId('selection').replaceChildren(element('h2', title), element('span', kinds[type], 'tag ' + type));
  byId('announcement').textContent = [title, item.id, kinds[type]].join('. ');
  byId('pick').value = String(index);
  byId('jump').hidden = !active.errors.length || (active.errors.length === 1 && Boolean(error));
  for (const cell of byId('rows').querySelectorAll('.current')) cell.classList.remove('current');
  const strip = byId('rows').querySelector('.selected .strip');
  strip?.children[index].classList.add('current');
  const notices = element('div', '', 'notices');
  notices.append(element('h3', 'Original notice'), element('p', item.before),
    element('h3', 'Update'), element('p', item.after));
  const answers = element('div', '', 'answers');
  answers.append(schedule('Expected', item.expected));
  const paired = suite.key !== 'main' && suites.filter(s => s.key !== 'main').map(s => ({
    suite: s, item: s.cases.find(c => c.id === item.id), row: s.rows.find(r => r.key === active.key),
  }));
  if (paired && paired.length === 2 && paired.every(p => p.row?.status === 'complete' && p.item)) {
    for (const pair of paired) {
      const answer = schedule(labels[pair.suite.key] + ' prompt', pair.item.actual[active.key], item.expected);
      const issue = pair.row.errors.find(e => e.id === item.id);
      const outcome = issue ? kind(issue) : 'correct';
      answer.children[0].append(element('span', kinds[outcome], 'tag ' + outcome));
      if (pair.suite === suite) answer.className = 'chosen';
      answers.append(answer);
    }
  } else {
    answers.append(schedule('Model output', item.actual[active.key], item.expected));
  }
  byId('details').replaceChildren(notices, answers);
}

function caseStrip(row) {
  const strip = element('div', '', 'strip');
  const errors = new Map(row.errors.map(error => [error.id, error]));
  const summary = row.errors.map(error => error.id + ' ' + kinds[kind(error)]).join(', ');
  strip.setAttribute('role', 'img');
  strip.setAttribute('aria-label', summary || 'All decisions correct');
  for (const [i, item] of suite.cases.entries()) {
    const error = errors.get(item.id);
    const type = error ? kind(error) : 'correct';
    const mark = element('i', '', type);
    mark.title = item.id + ' · ' + kinds[type];
    mark.caseNumber = i;
    if (i && i % 5 === 0) mark.classList.add('group');
    strip.append(mark);
  }
  return strip;
}

function selectRow(tr, row, index = caseIndex) {
  active = row;
  for (const candidate of byId('rows').children) {
    const selected = tr === candidate;
    candidate.classList.toggle('selected', selected);
    candidate.querySelector('button').setAttribute('aria-pressed', String(selected));
  }
  const errors = new Map(row.errors.map(e => [e.id, kinds[kind(e)]]));
  byId('pick').replaceChildren(...suite.cases.map(({ id }, i) => {
    const option = element('option', id);
    if (errors.has(id)) option.setAttribute('aria-label', id + ' · ' + errors.get(id));
    option.value = String(i);
    return option;
  }));
  showCase(index);
}

function modelRow(row, count) {
  const tr = element('tr');
  const model = element('th');
  model.scope = 'row';
  const button = element('button', names.get(row.key));
  button.type = 'button';
  button.setAttribute('aria-controls', 'review');
  model.append(button);
  tr.addEventListener('click', event => {
    selectRow(tr, row, event.target.caseNumber);
    if (window.matchMedia('(max-width:840px)').matches) {
      byId('review').scrollIntoView({ block: 'nearest' });
    }
  });
  const percent = Number((100 * row.correct / count).toFixed(1)) + '%';
  const accuracy = element('td', '', 'accuracy');
  accuracy.append(element('b', percent), element('span', row.correct + '/' + count));
  const cases = element('td');
  cases.append(caseStrip(row));
  tr.append(model, accuracy, cases);
  function metric(label, value, style) {
    const cell = element('td', value, style);
    cell.prepend(element('span', label, 'mobile'));
    tr.append(cell);
  }
  metric('False', row.falseChanges, row.falseChanges ? 'false' : '');
  metric('Missed', row.missedChanges, row.missedChanges ? 'missed' : '');
  metric('Wrong', row.wrongDetails, row.wrongDetails ? 'wrong' : '');
  const latency = row.medianLatencyMs;
  const cost = row.costUsd;
  metric('Median', Number.isFinite(latency) ? (latency / 1000).toFixed(2) + ' s' : '—');
  metric('USD', Number.isFinite(cost) ? '$' + cost.toFixed(5) : '—');
  return tr;
}

function showSuite(index) {
  const previousId = suite?.cases[caseIndex]?.id;
  suite = suites[index];
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  byId('results').setAttribute('aria-labelledby', tabs[index].id);
  const scored = suite.rows.filter(row => row.status === 'complete');
  byId('summary').textContent = suite.key === 'main'
    ? suite.count + ' notice pairs · Original prompt'
    : suite.count + ' virtual venue cases · ' + labels[suite.key] + ' prompt';
  byId('rule').hidden = suite.key === 'main';
  byId('rule-label').textContent = 'Added in the clarified prompt';
  byId('clarification').textContent = clarification;
  byId('cases').textContent = 'Cases 1–' + suite.count;
  byId('unscored').replaceChildren();
  for (const [status, label] of [['incomplete', 'Incomplete'], ['pending', 'Pending']]) {
    const list = suite.rows.filter(row => row.status === status).map(row => names.get(row.key));
    if (!list.length) continue;
    const line = element('p');
    line.append(element('strong', label), element('span', list.join('   ·   ')));
    byId('unscored').append(line);
  }
  document.querySelector('table').hidden = !scored.length;
  document.querySelector('.key').hidden = !scored.length;
  byId('review').hidden = !scored.length;
  byId('instruction').textContent = !scored.length ? 'Only complete runs receive scores.'
    : 'Select a mark to inspect a case. Switch models to compare answers.';
  const body = byId('rows');
  body.replaceChildren(...scored.map(row => modelRow(row, suite.count)));
  if (scored.length) {
    const selected = scored.find(row => row.key === active?.key)
      ?? scored.find(row => row.errors.length) ?? scored[0];
    const previous = suite.cases.findIndex(c => c.id === previousId);
    const firstError = selected.errors[0] ?? scored.find(row => row.errors.length)?.errors[0];
    const first = suite.cases.findIndex(c => c.id === firstError?.id);
    selectRow(body.children[scored.indexOf(selected)], selected, previous >= 0 ? previous : Math.max(0, first));
  }
}

byId('version').textContent = 'v' + version;
const online = ['http:', 'https:'].includes(globalThis.location?.protocol);
byId('offline').hidden = online;
byId('download').hidden = !online;
if (online) byId('download').href = globalThis.location.pathname;
for (const model of models) byId('models').append(element('li', model.id));
byId('guide-button').onclick = () => byId('guide').showModal();
byId('prev').onclick = () => showCase((caseIndex + suite.count - 1) % suite.count);
byId('next').onclick = () => showCase((caseIndex + 1) % suite.count);
byId('pick').onchange = event => showCase(Number(event.target.value));
byId('jump').onclick = () => {
  const indexes = active.errors.map(e => suite.cases.findIndex(c => c.id === e.id));
  showCase(indexes.find(i => i > caseIndex) ?? indexes[0]);
  if (byId('jump').hidden) byId('pick').focus();
};
suites.forEach((suite, index) => {
  const tab = element('button', labels[suite.key] ?? suite.title);
  tab.type = 'button';
  tab.id = 'tab-' + index;
  tab.append(element('span', suite.count));
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', 'results');
  tab.onclick = () => showSuite(index);
  tab.onkeydown = event => {
    const n = tabs.length;
    const target = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }[event.key];
    if (typeof target !== 'number') return;
    event.preventDefault();
    tabs[target].focus();
    showSuite(target);
  };
  byId('tabs').append(tab);
  tabs.push(tab);
});
showSuite(0);
