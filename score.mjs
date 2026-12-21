import { readFileSync } from 'node:fs';
import { checkPrediction, score } from './scoring.mjs';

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
    if (ids) {
      if (!ids.has(id)) throw new Error(`${where}: unknown id`);
      const error = checkPrediction(row);
      if (error) throw new Error(`${where}: ${error}`);
    }
    records.set(id, row);
  }
  if (!ids && !records.size) throw new Error('No notices found');
  for (const id of ids ?? []) {
    if (!records.has(id)) throw new Error(`${label}: missing id ${id}`);
  }
  return records;
}

try {
  if (process.argv.length !== 3) throw new Error('Usage: node score.mjs predictions.jsonl');
  const notices = readRecords(new URL('./notices.jsonl', import.meta.url), 'notices');
  const ids = new Set(notices.keys());
  const expected = readRecords(new URL('./expected.jsonl', import.meta.url), 'expected answers', ids);
  const predictions = readRecords(process.argv[2], 'predictions', ids);
  console.log(score(ids, expected, predictions));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
