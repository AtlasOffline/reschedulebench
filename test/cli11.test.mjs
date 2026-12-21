import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { comparison, markdown } from '../eval/report.mjs';
import { renderHtml } from '../eval/view.mjs';

const root = join(import.meta.dirname, '..');
const read = path => readFileSync(join(root, path), 'utf8');
const run = (cwd, ...args) => spawnSync(process.execPath, ['compare.mjs', ...args],
  { cwd, encoding: 'utf8', env: { ...process.env, OPENROUTER_API_KEY: '' } });

test('version, Markdown, JSON and both published tables reproduce the evidence', () => {
  const data = comparison();
  assert.equal(JSON.parse(read('package.json')).version, data.version);
  assert.equal(JSON.parse(read('package.json')).license, 'MIT');
  assert.equal(run(root).stdout, markdown(data));
  assert.deepEqual(JSON.parse(run(root, '--json').stdout), data);
  assert.ok(read('evaluations/README.md').includes(markdown(data).split('\n').slice(2).join('\n').trimEnd()));
  const intro = read('README.md');
  for (const [i, { name }] of data.models.entries()) {
    const [main, original, clarified] = data.suites.map(s => s.rows[i]);
    const cells = [name, main.correct + '/50', original.correct + '/18', clarified.correct + '/18',
      main.medianLatencyMs + ' ms', '$' + main.costUsd.toFixed(6)];
    assert.ok(intro.includes('| ' + cells.join(' | ') + ' |'), name);
  }
});

test('HTML is reproducible in a clean folder and never replaces an unrelated file', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'reschedulebench-html-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const path of ['eval', 'compare.mjs', 'scoring.mjs', 'notices.jsonl', 'expected.jsonl',
    'protocol', 'evaluations', 'follow-up']) cpSync(join(root, path), join(cwd, path), { recursive: true });
  const html = join(cwd, 'local', 'report.html');
  const expected = renderHtml(comparison());
  assert.equal(read('docs/report.html'), expected, 'Rebuild the downloadable report after changing its data or viewer');
  for (let i = 0; i < 2; i++) {
    assert.equal(run(cwd, '--html').status, 0);
    assert.equal(readFileSync(html, 'utf8'), expected);
  }
  writeFileSync(html, '<p>Other report</p>');
  assert.equal(run(cwd, '--html').status, 1);
  assert.equal(readFileSync(html, 'utf8'), '<p>Other report</p>');
  mkdirSync(join(cwd, 'empty'));
  assert.equal(run(cwd, '--from', 'empty').status, 1);
  assert.deepEqual(JSON.parse(run(cwd, '--from', 'evaluations', '--json').stdout), comparison());
});

test('invalid CLI arguments fail without printing the supplied string', () => {
  for (const args of [['--html', '--json'], ['--from'], ['--from', 'invalid-input-here'], ['invalid-input-here']]) {
    const result = run(root, ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /invalid-input-here/);
  }
});
