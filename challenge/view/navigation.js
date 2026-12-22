// The theme is the only saved preference. Blocked storage never prevents offline use.
const themeKey = 'reschedulebench-theme';
function theme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  get('theme').setAttribute('aria-pressed', String(dark));
  get('theme').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
}
let dark = false;
try { dark = window.localStorage.getItem(themeKey) === 'dark'; } catch { /* Storage may be blocked. */ }
theme(dark);
get('theme').onclick = () => {
  dark = !dark;
  theme(dark);
  try { window.localStorage.setItem(themeKey, dark ? 'dark' : 'light'); } catch { /* Session only. */ }
};

const views = {
  overview: 'Model comparison',
  analysis: 'Prompt analysis',
  matrix: 'Case matrix',
  review: 'Case explorer',
};
let page;
let originPage = 'overview';
let returnTarget;
let restoring = false;

function interesting(model) {
  const a = model.original.results;
  const b = model.guided.results;
  return all.find(i => correct(a[i]) !== correct(b[i])) ?? all.find(i => !correct(b[i])) ?? 0;
}

function saveLink(push = false) {
  if (restoring || !models.length) return;
  const args = page === 'review'
    ? { model: active.key, case: cases[selected].id, prompt: promptKey }
    : { view: page, prompt: promptKey };
  const fragment = '#' + new URLSearchParams(args);
  if (location.hash === fragment) return;
  try {
    if (push) history.pushState(null, '', fragment);
    else history.replaceState(null, '', fragment);
  } catch { /* Sandboxed file previews may block history updates. */ }
}

function display(next, focus = true) {
  if (next === 'review' && page && page !== next) originPage = page;
  dismissTip();
  page = next;
  for (const key of Object.keys(views)) {
    get(key).hidden = key !== page;
    if (key === page) get('tab-' + key).setAttribute('aria-current', 'page');
    else get('tab-' + key).removeAttribute('aria-current');
  }
  get('title').textContent = views[page];
  get('toggle').hidden = page !== 'overview' && page !== 'matrix';
  get('prompts').hidden = page !== 'analysis';
  get('back').hidden = page !== 'review' || !models.length;
  get('back').textContent = '← Back to ' + get('tab-' + originPage).textContent.toLowerCase();
  const scope = models.length + (models.length === 1 ? ' model' : ' models') + ' · ' + total + ' fictional notice pairs';
  if (page === 'review') {
    describeCase();
  } else if (page === 'overview') {
    get('summary').textContent = 'Did the meeting actually move?  ' + scope;
  } else if (page === 'analysis') {
    get('summary').textContent = 'Original defines a confirmed move. Guided adds checks for dates, venues and revisions.';
  } else {
    get('summary').textContent = scope + ' · Select a cell to inspect both answers.';
  }
  if (focus) {
    window.scrollTo(0, 0);
    get('title').focus({ preventScroll: true });
  }
}

// Store the origin before opening an answer so returning restores keyboard focus.
function navigate(next, trigger) {
  if (next === page) return;
  if (next === 'review') returnTarget = trigger;
  display(next);
  saveLink(true);
}

function inspect(model, index, trigger) {
  active = model;
  selected = index;
  get('topic').value = '';
  get('across').open = false;
  refresh('all');
  navigate('review', trigger);
}

function setPrompt(key) {
  promptKey = key;
  for (const name of Object.keys(labels)) get(name).setAttribute('aria-pressed', String(name === key));
  scoreboard();
  matrix();
}

for (const key of Object.keys(labels)) get(key).onclick = () => {
  if (promptKey === key) return;
  setPrompt(key);
  get('announce').textContent = labels[key] + ' prompt results';
  saveLink();
};
for (const key of Object.keys(views)) get('tab-' + key).onclick = () => navigate(key, get('tab-' + key));
get('back').onclick = () => {
  navigate(originPage);
  returnTarget?.focus();
};

function restore() {
  restoring = true;
  const link = new URLSearchParams(location.hash.slice(1));
  const index = cases.findIndex(c => c.id === link.get('case'));
  const view = link.get('view');
  const next = index >= 0 || !models.length ? 'review'
    : ['overview', 'matrix', 'analysis'].includes(view) ? view : 'overview';
  active = models.find(m => m.key === link.get('model')) ?? defaultModel;
  selected = index >= 0 ? index : active ? interesting(active) : 0;
  get('topic').value = '';
  returnTarget = undefined;
  if (models.length) setPrompt(link.get('prompt') === 'original' ? 'original' : 'guided');
  refresh('all');
  display(next, Boolean(page));
  restoring = false;
}

if (models.length) analysis();
restore();
window.onhashchange = restore;
