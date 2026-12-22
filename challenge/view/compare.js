// Comparison and prompt analysis use the same public, ID-aligned observations.
const delta = model => model.guided.correct - model.original.correct;
const sign = n => (n > 0 ? '+' : '') + n;
const tone = n => n > 0 ? 'positive' : n < 0 ? 'negative' : 'neutral';
const percent = n => Number((100 * n / total).toFixed(1)) + '%';
const byName = (a, b) => a.name.localeCompare(b.name, 'en');
const fields = ['name', 'correct', 'delta', 'medianLatencyMs', 'costUsd'];
let sortBy = 'correct';
let ascending = false;

// Small inline, decorative marks. The text labels carry the model identities.
function mark(key) {
  const family = { nano: 'mini', qwen35: 'qwen9' }[key] ?? key;
  const paths = {
    claude: 'M12 2v20M2 12h20M7 3.34l10 17.32M3.34 7l17.32 10M7 20.66 17 3.34M3.34 17 20.66 7',
    grok: 'M18 9a7 7 0 0 1-10 9m-2-3A7 7 0 0 1 16 6M3 21 21 3',
    mistral: 'M4 19V6l8 8 8-8v13M4 11l8 8 8-8',
    gemini: 'M12 3C13 9 15 11 21 12 15 13 13 15 12 21 11 15 9 13 3 12 9 11 11 9 12 3Z',
    deepseek: 'M3 12q4 10 15 2l4-6-5 1-4-4v5Q8 6 3 12ZM8 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2',
    llama: 'M3 15c0-6 3-11 8-5s5 7 8 7c4 0 0-15-5-9s-5 9-9 9q-2 0-2-2Z',
    mini: 'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 5v9M12 12l8-5M9 5l7 5v5',
    qwen9: 'M3 7h11l7 10H10zM3 17l7-11h4l7 11-9 4z',
  };
  const container = node('span', '', 'mark ' + family);
  const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const icon = svg('svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = svg('path');
  path.setAttribute('d', paths[family] ?? 'M12 3l8 9-8 9-8-9z');
  icon.append(path);
  container.append(icon);
  return container;
}

function rowFor(model) {
  const stats = model[promptKey];
  const tr = node('tr');
  tr.setAttribute('data-model', model.key);
  const heading = node('th', '', 'name');
  heading.scope = 'row';
  const choose = node('button', model.name);
  choose.title = model.id;
  choose.prepend(mark(model.key));
  heading.append(choose);
  const rate = node('td', '', 'rate');
  const meter = node('span', '', 'meter');
  const track = node('span', '', 'track');
  const bar = node('span');
  bar.style.width = 100 * stats.correct / total + '%';
  track.append(bar);
  meter.append(track, node('strong', percent(stats.correct)));
  rate.append(meter);
  const count = node('td', String(stats.correct), 'count');
  count.append(node('span', ' / ' + total));
  const change = node('td', '', 'delta');
  change.append(node('strong', sign(delta(model)), tone(delta(model))));
  const ms = stats.medianLatencyMs;
  const median = node('td', Number.isFinite(ms) ? (ms / 1000).toFixed(2) + ' s' : '—', 'median');
  median.title = time(ms);
  const price = node('td', cost(stats.costUsd, 5), 'price');
  price.title = 'Total USD for ' + total + ' ' + labels[promptKey] + ' requests';
  const arrow = node('td', '', 'go');
  arrow.setAttribute('aria-hidden', 'true');
  tr.append(heading, rate, count, change, median, price, arrow);
  tr.onclick = () => inspect(model, interesting(model), choose);
  return tr;
}

function scoreboard() {
  const value = m => sortBy === 'delta' ? delta(m) : m[promptKey][sortBy];
  const sorted = [...models].sort((a, b) => {
    if (sortBy === 'name') return byName(a, b) * (ascending ? 1 : -1);
    const x = value(a), y = value(b);
    // Missing times and costs always sort last.
    if (Number.isFinite(x) !== Number.isFinite(y)) return Number.isFinite(x) ? -1 : 1;
    return (x - y) * (ascending ? 1 : -1) || byName(a, b);
  });
  for (const key of fields) {
    const heading = get('sort-' + key).parentElement;
    if (key === sortBy) heading.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    else heading.removeAttribute('aria-sort');
  }
  get('rows').replaceChildren(...sorted.map(rowFor));
  get('caption').textContent = labels[promptKey] + ' prompt. Select a column to sort or a model to inspect its answers.';
}

for (const field of fields) {
  get('sort-' + field).onclick = () => {
    ascending = sortBy === field ? !ascending : !['correct', 'delta'].includes(field);
    sortBy = field;
    scoreboard();
    get('announce').textContent = get('sort-' + field).textContent + (ascending ? ' ascending' : ' descending');
  };
}

function analysis() {
  const sorted = [...models].sort((a, b) => delta(b) - delta(a) || byName(a, b));
  const group = (n, label) => {
    const count = sorted.filter(m => Math.sign(delta(m)) === n).length;
    const item = node('div', '', tone(n));
    item.append(node('strong', String(count)), node('span', label));
    return item;
  };
  get('tally').replaceChildren(group(1, 'Improved'), group(0, 'Tied'), group(-1, 'Declined'));
  const sum = key => models.reduce((s, m) => s + m[key].correct, 0);
  const pairs = models.length * total;
  get('study-copy').textContent = 'Across ' + pairs + ' paired decisions, Original got ' + sum('original')
    + ' right and Guided got ' + sum('guided') + ' right. Each model saw the same ' + total + ' notice pairs.';
  get('chart-copy').textContent = 'Guided minus Original, out of ' + total + ' cases per model.';
  const max = Math.max(1, ...models.map(m => Math.abs(delta(m))));
  const ticks = max % 2 ? [-max, 0, max] : [-max, -max / 2, 0, max / 2, max];
  get('scale').replaceChildren(...ticks.map(n => node('span', sign(n))));
  get('chart-rows').replaceChildren(...sorted.map(model => {
    const value = delta(model);
    const row = node('button', '', 'plot');
    const graph = node('span', '', 'graph');
    graph.setAttribute('aria-hidden', 'true');
    const bar = node('span', '', tone(value));
    bar.style.width = 50 * Math.abs(value) / max + '%';
    graph.append(bar);
    const score = node('span', model.original.correct + ' → ' + model.guided.correct);
    row.append(node('span', model.name), graph, node('strong', sign(value), tone(value)), score);
    row.setAttribute('aria-label', model.name + ', Original ' + model.original.correct +
      ', Guided ' + model.guided.correct + ', net ' + sign(value) + '. Explore cases');
    row.onclick = () => inspect(model, interesting(model), row);
    return row;
  }));

  // Derive the example from this run, including when replaying a subset.
  const i = example < 0 ? interesting(defaultModel) : example;
  const item = cases[i];
  const a = defaultModel.original.results[i];
  const b = defaultModel.guided.results[i];
  get('example').textContent = 'Explore ' + item.id + ' →';
  get('feature-label').textContent = item.id + '  /  ' + item.category;
  get('feature-title').textContent = i === example ? 'August 9 or September 8?' : defaultModel.name;
  let story = defaultModel.name + ' scored ' + defaultModel.original.correct + '/' + total
    + ' with Original and ' + defaultModel.guided.correct + '/' + total + ' with Guided.';
  if (i === example && a.type === 'missed' && correct(b)) {
    story = defaultModel.name + ' proposed no change with Original. With Guided it chose September 8.';
    if (b.completionTokens > 2048) story += ' The provider reported '
      + b.completionTokens.toLocaleString('en-US') + ' completion tokens against 2,048 requested.';
  }
  get('feature-copy').textContent = story;
  for (const key of ['example', 'feature-open']) {
    get(key).onclick = () => inspect(defaultModel, i, get(key));
  }
}

const glyph = { correct: '', false: '+', missed: '−', wrong: '×', invalid: '!' };
const errorFields = { false: 'falseChanges', missed: 'missedChanges', wrong: 'wrongDetails', invalid: 'invalid' };

function errorCounts(model) {
  const row = node('tr');
  const heading = node('th', model.name);
  heading.scope = 'row';
  row.append(heading);
  for (const [type, key] of Object.entries(errorFields)) {
    const cell = node('td', String(model[promptKey][key]));
    cell.prepend(node('span', verdict[type], 'mobile'));
    row.append(cell);
  }
  return row;
}

// Keep a single non-interactive label clear of the panel edges and scroll position.
const tip = get('case-tip');
function pointTo(cell, label) {
  tip.textContent = label;
  tip.hidden = false;
  const rect = cell.getBoundingClientRect();
  const x = rect.left + (rect.width - tip.offsetWidth) / 2;
  tip.style.left = Math.max(8, Math.min(x, window.innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = (rect.top > tip.offsetHeight + 8
    ? rect.top - tip.offsetHeight - 3 : rect.bottom + 3) + 'px';
}
function dismissTip() { tip.hidden = true; }
window.onscroll = window.onresize = dismissTip;
window.onkeydown = event => { if (event.key === 'Escape') dismissTip(); };

function matrix() {
  dismissTip();
  const sorted = [...models].sort((a, b) => b[promptKey].correct - a[promptKey].correct || byName(a, b));
  const groups = Math.ceil(total / 8);
  const axis = get('axis');
  const pad = n => String(n).padStart(2, '0');
  axis.replaceChildren();
  for (let i = 0; i < total; i += 8) {
    const range = node('span', pad(i + 1));
    range.append(node('i'), pad(Math.min(i + 8, total)));
    axis.append(range);
  }
  get('matrix').style.setProperty('--groups', groups);
  const grid = [];
  const caption = labels[promptKey] + ' · ' + sorted.reduce((sum, m) => sum + m[promptKey].correct, 0)
    + ' of ' + sorted.length * total + ' exact matches';
  get('matrix-caption').textContent = caption;
  function drawRow(model, rowIndex) {
    const row = node('div', '', 'mrow');
    const stats = model[promptKey];
    const name = node('button', model.name);
    name.onclick = () => inspect(model, interesting(model), name);
    const strip = node('div', '', 'strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', model.name + '. Use arrow keys to navigate cases.');
    const cells = [];
    grid.push(cells);
    let group;
    stats.results.forEach((result, i) => {
      if (i % 8 === 0) {
        group = node('div', '', 'block');
        strip.append(group);
      }
      const cell = node('button', '', 'cell ' + result.type);
      const label = model.name + ' · ' + cases[i].id + ' · ' + verdict[result.type];
      cell.setAttribute('aria-label', label);
      cell.setAttribute('data-model', model.key);
      cell.setAttribute('data-case', cases[i].id);
      cell.onpointerenter = e => { if (e.pointerType === 'mouse') pointTo(cell, label); };
      cell.onpointerleave = dismissTip;
      cell.tabIndex = i === 0 ? 0 : -1;
      cell.append(node('span', glyph[result.type]));
      cell.onfocus = () => {
        for (const button of cells) button.tabIndex = button === cell ? 0 : -1;
        if (cell.matches(':focus-visible')) pointTo(cell, label);
      };
      cell.onblur = dismissTip;
      cell.onkeydown = event => {
        const target = {
          ArrowLeft: cells[i - 1], ArrowRight: cells[i + 1],
          ArrowUp: grid[rowIndex - 1]?.[i], ArrowDown: grid[rowIndex + 1]?.[i],
          Home: cells[0], End: cells.at(-1),
        }[event.key];
        if (target?.focus) {
          event.preventDefault();
          target.focus();
        }
      };
      cell.onclick = () => { dismissTip(); inspect(model, i, cell); };
      cells.push(cell);
      group.append(cell);
    });
    const score = node('span', String(stats.correct));
    score.append(node('i', '/' + total));
    row.append(name, strip, score, node('strong', percent(stats.correct)));
    return row;
  }
  get('matrix-rows').replaceChildren(...sorted.map(drawRow));
  get('legend').replaceChildren(...Object.entries(glyph).map(([type, symbol]) => {
    const label = node('span', verdict[type]);
    label.prepend(node('b', symbol, type));
    return label;
  }));
  get('error-rows').replaceChildren(...sorted.map(errorCounts));
  get('errors-title').textContent = labels[promptKey] + ' prompt error counts by model.';
}

get('errors').onclick = () => {
  const panel = get('breakdown');
  panel.hidden = !panel.hidden;
  get('errors').textContent = panel.hidden ? 'Show error counts ↓' : 'Hide error counts ↑';
  get('errors').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) panel.scrollIntoView({ block: 'nearest' });
};
