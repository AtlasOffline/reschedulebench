import { readFileSync } from 'node:fs';

const details = ['date', 'time', 'location'];

function hasFields(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every(field => Object.hasOwn(value, field));
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  // Round-trip to catch dates that JS rolls forward, such as February 30.
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function checkPrediction(row) {
  if (!hasFields(row, ['id', 'changes']) || !Array.isArray(row.changes) || row.changes.length > 1) {
    return 'expected id and changes (an array of zero or one schedule)';
  }
  if (!row.changes.length) return;
  const schedule = row.changes[0];
  if (!hasFields(schedule, details)) return 'expected exactly date, time and location';
  const { date, time, location } = schedule;
  if (!validDate(date)) return 'expected a calendar date (YYYY-MM-DD)';
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return 'expected local time (HH:mm)';
  if (typeof location !== 'string' || !location.trim() || location !== location.trim() || /[\x00-\x1f]/.test(location)) {
    return 'expected a nonempty, trimmed location';
  }
}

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

function score(ids, expected, predictions) {
  const falseChanges = [], missed = [], wrong = [];
  let correct = 0;
  for (const id of ids) {
    const [answer] = expected.get(id).changes;
    const [guess] = predictions.get(id).changes;
    if (!answer && guess) falseChanges.push(id);
    else if (answer && !guess) missed.push(id);
    else {
      const fields = details.filter(field => answer?.[field] !== guess?.[field]);
      if (fields.length) wrong.push(`${id} (${fields.join(', ')})`);
      else correct++;
    }
  }
  const summary = items => items.length ? `${items.length} — ${items.join(', ')}` : '0';
  return [
    `Correct: ${correct}/${ids.size}`,
    `False changes: ${summary(falseChanges)}`,
    `Missed changes: ${summary(missed)}`,
    `Wrong details: ${summary(wrong)}`,
  ].join('\n');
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
