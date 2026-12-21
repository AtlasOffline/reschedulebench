const details = ['date', 'time', 'location'];

// JSON.parse silently replaces repeated keys. In a valid notice or prediction
// each field occurs once, even across the single nested schedule.
export function repeatedField(line) {
  const seen = new Set();
  for (const [, token, colon] of line.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?/g)) {
    if (!colon) continue;
    const key = JSON.parse(token);
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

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

export function checkPrediction(row) {
  if (!hasFields(row, ['id', 'changes']) || !Array.isArray(row.changes) || row.changes.length > 1) {
    return 'expected id and changes (an array of zero or one schedule)';
  }
  if (typeof row.id !== 'string' || !row.id.trim()) return 'missing or invalid id';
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

export function checkNotice(row) {
  if (!hasFields(row, ['id', 'before', 'after'])
      || ![row.id, row.before, row.after].every(value => typeof value === 'string' && value.trim())) {
    return 'expected exactly id, before and after as nonempty strings';
  }
}

// Both the single-file CLI and the comparison report use this exact decision.
export function decision([answer], [guess]) {
  if (!answer && guess) return { type: 'false' };
  if (answer && !guess) return { type: 'missed' };
  const fields = details.filter(field => answer?.[field] !== guess?.[field]);
  return { type: fields.length ? 'wrong' : 'correct', fields };
}

export function score(ids, expected, predictions) {
  const falseChanges = [], missed = [], wrong = [];
  let correct = 0;
  for (const id of ids) {
    const { type, fields } = decision(expected.get(id).changes, predictions.get(id).changes);
    if (type === 'false') falseChanges.push(id);
    else if (type === 'missed') missed.push(id);
    else if (type === 'wrong') wrong.push(`${id} (${fields.join(', ')})`);
    else correct++;
  }
  const summary = items => items.length ? `${items.length} — ${items.join(', ')}` : '0';
  return [
    `Correct: ${correct}/${ids.size}`,
    `False changes: ${summary(falseChanges)}`,
    `Missed changes: ${summary(missed)}`,
    `Wrong details: ${summary(wrong)}`,
  ].join('\n');
}
