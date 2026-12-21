import { readFileSync } from 'node:fs';
import { checkNotice, checkPrediction, repeatedField, score } from './scoring.mjs';

const usage = 'Usage: node score.mjs [--split] predictions.jsonl';
const original = new Set(['nb-01', 'nb-02', 'nb-03', 'nb-04', 'nb-05', 'nb-06']);

function readRecords(file, label, ids) {
  let contents;
  try {
    contents = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
  } catch {
    throw new Error(`Cannot read ${label} as UTF-8`);
  }
  const records = new Map();
  const lines = contents.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  for (const [i, line] of lines.entries()) {
    const where = `${label}, line ${i + 1}`;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(`${where}: invalid JSON`);
    }
    const id = row?.id;
    if (typeof id !== 'string' || !id.trim()) throw new Error(`${where}: missing or invalid id`);
    if (records.has(id)) throw new Error(`${where}: duplicate id ${id}`);
    if (ids && !ids.has(id)) throw new Error(`${where}: unknown id`);
    const error = ids ? checkPrediction(row) : checkNotice(row);
    if (error) throw new Error(`${where}: ${error}`);
    if (repeatedField(line)) throw new Error(`${where}: duplicate field`);
    records.set(id, row);
  }
  if (!ids && !records.size) throw new Error('No notices found');
  for (const id of ids ?? []) {
    if (!records.has(id)) throw new Error(`${label}: missing id ${id}`);
  }
  return records;
}

function main(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log(usage);
    console.log('  --split  Also show scores for the original six and the 44 added cases.');
    return;
  }
  const split = args[0] === '--split';
  const path = args[split ? 1 : 0];
  if (!path || path.startsWith('-') || args.length !== (split ? 2 : 1)) throw new Error(usage);
  const notices = readRecords(new URL('./notices.jsonl', import.meta.url), 'notices');
  const ids = new Set(notices.keys());
  const expected = readRecords(new URL('./expected.jsonl', import.meta.url), 'expected answers', ids);
  const predictions = readRecords(path, 'predictions', ids);
  const full = score(ids, expected, predictions);
  if (!split) return console.log(full);

  // Group by ID so shuffling either file never moves cases between groups.
  const demo = score(ids.intersection(original), expected, predictions);
  const added = score(ids.difference(original), expected, predictions);
  console.log(`Full set\n${full}\n\nOriginal six\n${demo}\n\nExpansion\n${added}`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
