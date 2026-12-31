import test from 'node:test';
import assert from 'node:assert/strict';
import MP_CORRECTIONS from '../src/n8n/record-corrections.js';
import {clockAt, runCodeStep} from './helpers/fetch-node.mjs';
import {runNode, groundTruth, marketAt} from './helpers/n8n.mjs';
import {publishers} from './helpers/publishers.mjs';

// W39: a figure of the record that was found wrong after publication is corrected with its date and the original; the
// stored figure and grade are never rewritten. Since W80 the Weekly names the calls and their results, and no longer the
// index's own move, so it has nothing to correct. The list stays on record.
const at = iso => Date.parse(iso) / 1000;
const call = (date, sentiment = 'Cautiously Bearish') => ({date, sentiment, confidence: 'High', verdict: 'PASS', marketTime: 0, claims: [], phase: 'beta'});
const grade = (priorDate, scoredDate, session, priorSession, actualChange, result) =>
  ({priorDate, scoredDate, priorSentiment: 'Cautiously Bearish', actualChange, result, gapDays: 1, model: null, marketTime: 0, band: 0.25, session, priorSession, phase: 'beta'});
// The US record of the week of Dec 13-19, 2026, as graded by the Dec 15-17 runs.
const weekState = (dec15 = {}) => ({
  mpLedger: {US: [call('2026-12-15'), call('2026-12-16')], CN: []},
  mpTrackRecord: {US: [
    grade('2026-12-12', '2026-12-15', '2026-12-14', '2026-12-11', '-1.15%', 'hit'),
    {...grade('2026-12-15', '2026-12-16', '2026-12-15', '2026-12-14', '-2.44%', 'hit'), ...dec15},
    grade('2026-12-16', '2026-12-17', '2026-12-16', '2026-12-15', '+1.17%', 'miss')], CN: []},
});

test('the Weekly of that week names the calls and their results, no market move, and leaves the record as it is', async () => {
  // Sunday Dec 20, 08:00 in Kuala Lumpur.
  const now = Date.parse('2026-12-20T00:00:00Z'), state = weekState(), before = structuredClone(state);
  const {items: [{json: {message}}]} = await runCodeStep('Compose Weekly Report', {respond: publishers('weekly', now), now, state});
  assert.match(message, /^📅 <b>MoatPillar Weekly<\/b> · Dec 13 to Dec 19 · /);
  assert.ok(message.includes('\nThe AI\'s calls: Tue Dec 15 Cautiously Bearish ✅ · Wed Dec 16 Cautiously Bearish ❌\n🎯 Daily AI calls are paused. The figures below cover past calls only.\nCumulative score from Dec 12 to Dec 17: 2 of 3 calls right.\n'), message);
  assert.doesNotMatch(message, /\d%|market moved|corrected/);
  assert.deepEqual(state, before);
});

test('a correction applies only to the exact grade it names', () => {
  const corrected = grades => MP_CORRECTIONS.forGrade('US', grades.mpTrackRecord.US[1]);
  assert.deepEqual([corrected(weekState()).published, corrected(weekState()).corrected], ['-2.44%', '-1.30%']);
  for (const other of [{actualChange: '-2.45%'}, {session: '2026-12-16'}, {priorDate: '2026-12-14'}]) assert.equal(corrected(weekState(other)), null, JSON.stringify(other));
  assert.equal(MP_CORRECTIONS.forGrade('CN', weekState().mpTrackRecord.US[1]), null, 'and only to its own edition');
});

test('each correction is well formed and dated after the session it corrects', () => {
  const keys = new Set();
  for (const c of MP_CORRECTIONS.LIST) {
    for (const day of [c.priorDate, c.session, c.correctedOn, c.baseUsed, c.baseCorrect]) assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
    for (const figure of [c.published, c.corrected]) assert.match(figure, /^[+-]\d+\.\d\d%$/);
    assert.ok(['US', 'CN'].includes(c.edition));
    assert.ok(c.baseUsed < c.baseCorrect && c.baseCorrect < c.session && c.session <= c.correctedOn);
    assert.equal(typeof c.gradeChanged, 'boolean');
    const key = c.edition + c.priorDate + c.session;
    assert.ok(!keys.has(key)); keys.add(key);
  }
});

// The correction was checked against the index's official closes on 2026-12-18; they are not ours to repeat here.
test('the grade of the S&P 500 correction is the scorer\'s with either figure', () => {
  const [c] = MP_CORRECTIONS.LIST;
  for (const change of [c.published, c.corrected]) {
    const state = {mpLedger: {US: [{...call(c.priorDate), marketTime: at('2026-12-14T21:00:00Z')}]}, mpTrackRecord: {US: []}};
    const data = {...groundTruth('US'), sp500Change: change, ...marketAt('US', at('2026-12-15T21:00:00Z'))};
    runNode('combine-all-data', [{json: data}], {state, context: {Date: clockAt(Date.parse('2026-12-16T13:00:05Z'))}});
    assert.equal(state.mpTrackRecord.US[0].result, 'hit', change);
  }
  assert.equal(c.gradeChanged, false);
});
