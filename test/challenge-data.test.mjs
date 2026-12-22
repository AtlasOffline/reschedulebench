import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkNotice, checkPrediction, decision, repeatedField } from '../scoring.mjs';

function rows(path) {
  return readFileSync(new URL('../' + path, import.meta.url), 'utf8')
    .trimEnd().split(/\r?\n/).map(line => {
      const record = JSON.parse(line);
      assert.equal(repeatedField(line), false, path + ' ' + record.id);
      return record;
    });
}

const notices = rows('challenge/notices.jsonl');
const answers = rows('challenge/expected.jsonl');
const notes = rows('challenge/notes.jsonl');
const idFor = n => 'hard-' + String(n).padStart(2, '0');

test('48 fresh cases have one input, key and explanation per ID and no labels in the inputs', () => {
  const ids = Array.from({ length: 48 }, (_, i) => idFor(i + 1));
  for (const records of [notices, answers, notes]) {
    assert.deepEqual(records.map(row => row.id), ids);
  }
  const old = [...rows('notices.jsonl'), ...rows('follow-up/virtual/notices.jsonl')];
  const texts = new Set(old.flatMap(({ before, after }) => [before, after]));
  for (const [i, notice] of notices.entries()) {
    const { id, before, after } = notice;
    assert.equal(checkNotice(notice), undefined, id);
    for (const text of [before, after]) {
      assert.ok(!texts.has(text), id);
      assert.doesNotMatch(text, /hard-\d+|[\x00-\x1f]/);
      texts.add(text);
    }
    assert.equal(checkPrediction(answers[i]), undefined, id);
    const [change] = answers[i].changes;
    if (change) assert.ok([before, after].some(text => text.includes(change.location)), id);
    assert.deepEqual(Object.keys(notes[i]).sort(), ['category', 'id', 'reason']);
    assert.ok(typeof notes[i].reason === 'string' && notes[i].reason.trim(), id);
  }
});

test('both prompt orders have two replacements and two abstentions in every category', () => {
  const categories = ['Revisions', 'Date math', 'Conditions', 'Ambiguity', 'Linked hearings', 'Virtual venues'];
  for (const category of categories) {
    for (const parity of [0, 1]) {
      const group = answers.filter((row, i) => notes[i].category === category && (i + 1) % 2 === parity);
      assert.equal(group.length, 4, category);
      const baseline = group.map(row => decision(row.changes, []).type).sort();
      assert.deepEqual(baseline, ['correct', 'correct', 'missed', 'missed'], category);
    }
  }
});

// Use UTC only as a timezone-independent representation of civil calendar arithmetic.
// None of the fictional towns uses offsets, daylight saving rules or real holidays.
test('derive the 24 confirmed replacements independently from the notice anchors', () => {
  const expected = new Map();
  function put(n, anchor, minutes, location) {
    const when = new Date(Date.parse(anchor + ':00Z') + minutes * 60_000).toISOString();
    expected.set(idFor(n), [{ date: when.slice(0, 10), time: when.slice(11, 16), location }]);
  }
  const day = 24 * 60;
  put(3, '2038-07-31T10:25', day, 'Folio Live');
  put(4, '2040-02-27T23:35', 2 * day + 50, 'Plow Barn');
  put(6, '2039-08-12T14:40', 10, 'Green Hall');
  put(8, '2036-03-06T15:40', 2 * day, 'Tiller House');
  put(9, '2035-03-10T14:20', 25, 'Grid Hall');
  put(12, '2035-05-03T18:45', 0, 'Bluefin Room');
  put(13, '2036-06-06T18:20', 0, 'South Atrium');
  put(14, '2037-10-01T00:10', -25, 'Bell Hall');
  put(16, '2034-06-04T16:30', 0, 'Mill Loft');
  put(17, '2037-12-18T16:30', 10, 'Spark Room');
  put(18, '2037-09-08T09:15', 0, 'Oyster House');
  const jury = new Date('2039-12-30T11:50:00Z');
  assert.equal(jury.getUTCDay(), 5);
  for (let remaining = 2; remaining > 0;) {
    jury.setUTCDate(jury.getUTCDate() + 1);
    if (![6, 0].includes(jury.getUTCDay()) && jury.toISOString().slice(0, 10) !== '2040-01-02') remaining--;
  }
  put(21, jury.toISOString().slice(0, 16), 35, 'Loom House');
  put(23, '2038-01-30T12:00', day + 110, 'Brook Hall');
  put(25, '2035-10-16T15:50', 55 + 15, 'Thorn Hall');
  put(26, '2035-05-26T10:00', 0, 'Loom Studio');
  put(29, '2036-03-01T00:20', -55, 'Hopper Hall');
  put(33, '2034-01-08T19:00', 15, 'Copper Gallery');
  put(34, '2037-11-09T12:00', day, 'Lock House');
  put(36, '2036-05-07T20:00', 0, 'Print Loft');
  put(39, '2034-12-09T13:00', -15, 'Note Hall');
  put(40, '2039-05-04T11:40', 20, 'East Court');
  put(44, '2039-09-11T20:15', -35, 'Atlas Hall');
  put(45, '2038-07-20T19:20', 0, 'Paper Mill Hall');
  put(47, '2039-07-07T09:35', 0, 'Cedar Gallery');
  assert.equal(expected.size, 24);
  for (const { id, changes } of answers) {
    assert.deepEqual(changes, expected.get(id) ?? [], id);
  }
});
