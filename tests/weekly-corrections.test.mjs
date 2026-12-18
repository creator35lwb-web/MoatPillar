import test from 'node:test';
import assert from 'node:assert/strict';
import MP_CORRECTIONS from '../src/n8n/record-corrections.js';
import {runNode, groundTruth} from './helpers/n8n.mjs';

// W39: the Weekly restates the record. A figure found wrong after publication is shown with its dated
// correction and the original; the stored figure and grade are never rewritten.
const at = iso => Date.parse(iso) / 1000;
const clockAt = iso => class extends Date {
  constructor(...args) { super(...(args.length ? args : [iso])); }
  static now() { return Date.parse(iso); }
};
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
// Sunday Dec 20, 08:00 in Kuala Lumpur: the scheduled Weekly.
const weekly = state => runNode('compose-weekly-report', [], {state, context: {Date: clockAt('2026-12-20T00:00:00Z')}})[0].json.message;

test('the Weekly shows the corrected S&P 500 move with the original and the date, and keeps the other lines', () => {
  const message = weekly(weekState());
  assert.match(message, /📅 <b>MoatPillar Weekly — Dec 13–19, 2026<\/b>/);
  assert.ok(message.includes('✅ hit — Tue 12-15 called Cautiously Bearish, market moved -1.30% <i>(corrected Dec 18: first published as -2.44%, ' +
    'measured from the Dec 11 close instead of the Dec 14 close; the grade is unchanged)</i>'), message);
  assert.ok(message.includes('✅ hit — Sat 12-12 called Cautiously Bearish, market moved -1.15%\n'));
  assert.ok(message.includes('❌ miss — Wed 12-16 called Cautiously Bearish, market moved +1.17%'));
  assert.equal(message.split('-2.44%').length - 1, 1, 'the original appears once, labelled as first published');
  assert.match(message, /Week: <b>2\/3<\/b>/);
  assert.match(message, /For comparison, the market fell on 2 of 3 judged days this week/);
});

test('the record itself is not rewritten', () => {
  const state = weekState(), before = structuredClone(state);
  weekly(state);
  assert.deepEqual(state, before);
});

test('a correction applies only to the exact grade it names', () => {
  for (const other of [{actualChange: '-2.45%'}, {session: '2026-12-16'}, {priorDate: '2026-12-14'}]) {
    const message = weekly(weekState(other));
    assert.doesNotMatch(message, /corrected Dec 18/, JSON.stringify(other));
  }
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

test('the S&P 500 correction matches the official closes, and the grade is the scorer\'s with either figure', () => {
  // S&P Dow Jones Indices via FRED (series SP500), read 2026-12-18.
  const close = {'2026-12-11': 7066.17, '2026-12-14': 6984.58, '2026-12-15': 6893.46};
  const pct = (a, b) => ((close[b] / close[a] - 1) * 100).toFixed(2) + '%';
  const [c] = MP_CORRECTIONS.LIST;
  assert.equal(pct(c.baseCorrect, c.session), c.corrected);
  assert.equal(pct(c.baseUsed, c.session), c.published);
  for (const [change, expected] of [[c.published, 'hit'], [c.corrected, 'hit']]) {
    const state = {mpLedger: {US: [{...call(c.priorDate), marketTime: at('2026-12-14T21:00:00Z')}]}, mpTrackRecord: {US: []}};
    const data = {...groundTruth('US'), sp500Change: change, sp500MarketTime: at('2026-12-15T21:00:00Z'),
      indexSessions: {sp500: {session: '2026-12-15', close: 6893.46, prevSession: '2026-12-14', prevClose: 6984.58, status: 'ok', reason: '', source: 'test'}}};
    runNode('combine-all-data', [{json: data}], {state, context: {Date: clockAt('2026-12-16T13:00:05Z')}});
    assert.equal(state.mpTrackRecord.US[0].result, expected, change);
  }
  assert.equal(c.gradeChanged, false);
});
