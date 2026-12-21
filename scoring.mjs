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

export function checkPrediction(row) {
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

export function score(ids, expected, predictions) {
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
