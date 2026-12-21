import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { checkNotice, checkPrediction, repeatedField, score } from '../scoring.mjs';

const usage = 'Usage: node follow-up/compare.mjs original.jsonl clarified.jsonl';
const ids = new Set(Array.from({ length: 18 }, (_, i) => 'vm-' + String(i + 1).padStart(2, '0')));

function readRows(path, label, validate = checkPrediction) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  } catch {
    throw new Error(`Cannot read ${label} as UTF-8`);
  }

  const rows = new Map();
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  for (const [i, line] of lines.entries()) {
    const where = `${label}, line ${i + 1}`;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(`${where}: invalid JSON`);
    }
    const error = validate(row);
    if (error) throw new Error(`${where}: ${error}`);
    if (repeatedField(line)) throw new Error(`${where}: duplicate field`);
    if (!ids.has(row.id)) throw new Error(`${where}: unknown id`);
    if (rows.has(row.id)) throw new Error(`${where}: duplicate id ${row.id}`);
    rows.set(row.id, row);
  }
  for (const id of ids) {
    if (!rows.has(id)) throw new Error(`${label}: missing id ${id}`);
  }
  return rows;
}

function paired(expected, original, clarified) {
  const groups = { Improved: [], Regressed: [], 'Both correct': [], 'Both incorrect': [] };
  // After validation, exact object equality matches the scorer regardless of key order.
  for (const id of ids) {
    const first = isDeepStrictEqual(original.get(id), expected.get(id));
    const second = isDeepStrictEqual(clarified.get(id), expected.get(id));
    if (first && second) groups['Both correct'].push(id);
    else if (first) groups.Regressed.push(id);
    else if (second) groups.Improved.push(id);
    else groups['Both incorrect'].push(id);
  }
  return Object.entries(groups).map(([name, cases]) =>
    `${name}: ${cases.length}` + (cases.length ? ' — ' + cases.join(', ') : '')
  ).join('\n');
}

function main(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log(usage);
    console.log('Compare two predictions for each virtual meeting case. Improved means only the clarified prompt was correct.');
    return;
  }
  if (args.length !== 2 || args.some(path => !path || path.startsWith('-'))) throw new Error(usage);

  readRows(new URL('./virtual/notices.jsonl', import.meta.url), 'notices', checkNotice);
  const expected = readRows(new URL('./virtual/expected.jsonl', import.meta.url), 'expected answers');
  const original = readRows(args[0], 'original predictions');
  const clarified = readRows(args[1], 'clarified predictions');
  console.log([
    'Original prompt\n' + score(ids, expected, original),
    'Clarified prompt\n' + score(ids, expected, clarified),
    'Paired outcomes\n' + paired(expected, original, clarified),
  ].join('\n\n'));
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
