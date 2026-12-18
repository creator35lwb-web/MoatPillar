import test from 'node:test';
import assert from 'node:assert/strict';
import { runNode, groundTruth, FIXTURE_NOW, marketAt, datedMove } from './helpers/n8n.mjs';

const today = FIXTURE_NOW.slice(0, 10);
for (const edition of ['US', 'CN']) {
  const node = 'combine-all-data' + (edition === 'CN' ? '1' : '');
  const benchmark = edition === 'CN' ? 'csi300' : 'sp500';
  const run = (data, state = {}) => runNode(node, [{ json: data }], { state })[0].json;
  const priorState = (data, extra = {}) => ({
    mpLedger: { [edition]: [{ date: '2026-09-09', sentiment: 'Bearish', confidence: 'High', verdict: 'PASS',
      marketTime: data[benchmark + 'MarketTime'] - 86400, claims: [], phase: 'beta', ...extra }] },
    mpTrackRecord: { [edition]: [] },
  });

  test(`${edition}: shared combine derives watchlist evidence from fetched stock details`, () => {
    const data = groundTruth(edition); delete data.acmeChange;
    const result = run(data);
    assert.equal(result.acmeChange, '+0.50%');
    assert.equal(result.watchlistFactKeys, 'acmeChange');
    assert.equal(result.gold, data.gold);
    assert.equal(result._health.status, data._health.status);
  });

  test(`${edition}: advanced session scores once and retains a readable outcome on repeated runs`, () => {
    const data = groundTruth(edition); const state = priorState(data);
    const first = run(data, state);
    assert.equal(state.mpTrackRecord[edition].length, 1);
    assert.equal(state.mpTrackRecord[edition][0].result, 'hit');
    assert.equal(state.mpTrackRecord[edition][0].scoredDate, today);
    assert.equal(first.trackRecordAccuracy, '1/1 (100%)');
    assert.match(first.previousAnalysis, /2026-09-09.*Bearish/);
    const repeated = run(data, state);
    assert.equal(state.mpTrackRecord[edition].length, 1);
    assert.equal(repeated.trackRecordAccuracy, first.trackRecordAccuracy);
    assert.equal(repeated.trackRecordLast, first.trackRecordLast);
  });

  test(`${edition}: unchanged session, excessive gap, and missing session do not score`, () => {
    const data = groundTruth(edition);
    for (const override of [{ marketTime: data[benchmark + 'MarketTime'] }, { date: '2026-09-01' }, { marketTime: null }]) {
      const state = priorState(data, override); run(data, state);
      assert.equal(state.mpTrackRecord[edition].length, 0);
    }
  });

  test(`${edition}: valid flat and directional changes preserve the existing scoring band`, () => {
    for (const [change, expected] of [['+0.00%', 'flat'], ['-0.10%', 'flat'], ['+2.00%', 'miss'], ['-2.00%', 'hit']]) {
      const data = groundTruth(edition); data[benchmark + 'Change'] = change;
      const state = priorState(data); run(data, state);
      assert.equal(state.mpTrackRecord[edition][0].result, expected);
      assert.equal(state.mpTrackRecord[edition][0].actualChange, change);
    }
  });

  test(`${edition}: a verdict-less trailing record does not hide the previous stated sentiment`, () => {
    const data = groundTruth(edition); const state = priorState(data);
    state.mpLedger[edition].push({ date: today, sentiment: null, marketTime: null });
    const result = run(data, state);
    assert.match(result.previousAnalysis, /2026-09-09.*Bearish/);
    assert.equal(state.mpTrackRecord[edition][0].priorDate, '2026-09-09');
  });

  test(`${edition}: missing source health becomes an outage`, () => {
    const data = groundTruth(edition); delete data._health;
    const result = run(data);
    assert.equal(result._health.status, 'OUTAGE');
    assert.equal(result._health.missing[0], 'ALL');
  });
}

// ===== W3: one grade per call and per session, closed sessions only =====
// Session times are the exchange's own last-trade timestamps, in seconds; clocks are the run times.
const at = iso => Date.parse(iso) / 1000;
const clockAt = iso => class extends Date {
  constructor(...args) { super(...(args.length ? args : [iso])); }
  static now() { return Date.parse(iso); }
};
const runAt = (node, state, now, data) => runNode(node, [{ json: data }], { state, context: { Date: clockAt(now) } })[0].json;
// Calls written by the current code carry the beta phase (W25); tests/beta-record.test.mjs covers older calls.
const call = (date, marketTime) => ({ date, sentiment: 'Cautiously Bearish', confidence: 'High', verdict: 'PASS', marketTime, claims: [], phase: 'beta' });

test('US replay of 2026-10-03 to 10-08: the Oct 3 call is graded once, on the Monday close, never on a late wake', () => {
  // The AI layer was down from Oct 4 to Oct 6, so no newer call was written.
  const state = { mpLedger: { US: [call('2026-10-03', at('2026-10-02T20:00:00Z'))] }, mpTrackRecord: { US: [] } };
  // Tue Oct 6, 09:00 New York: the Monday close.
  runAt('combine-all-data', state, '2026-10-06T13:00:05Z', { ...groundTruth('US'), sp500Change: '+0.66%', ...marketAt('US', at('2026-10-05T20:00:00Z')) });
  const tr = state.mpTrackRecord.US;
  assert.equal(tr.length, 1);
  assert.equal(tr[0].result, 'miss');
  assert.equal(tr[0].session, '2026-10-05');
  assert.equal(tr[0].priorSession, '2026-10-02');
  // Wed Oct 7, 09:39 New York: the laptop woke 39 minutes late, nine minutes into trading.
  runAt('combine-all-data', state, '2026-10-07T13:39:14Z', { ...groundTruth('US'), sp500Change: '-0.62%', ...marketAt('US', at('2026-10-07T13:39:00Z')) });
  assert.equal(tr.length, 1, 'a partial move does not grade, and the call is already graded');
  // Thu Oct 8, 09:00 New York: the Wednesday close, still with no newer call.
  runAt('combine-all-data', state, '2026-10-08T13:00:05Z', { ...groundTruth('US'), sp500Change: '-0.40%', ...marketAt('US', at('2026-10-07T20:00:00Z')) });
  assert.equal(tr.length, 1, 'a call is graded once');
});

test('a run during trading waits for the close, for both exchanges', () => {
  for (const [edition, node, key, prior, open, closeRun, close] of [
    ['US', 'combine-all-data', 'sp500', '2026-09-08T20:00:00Z', ['2026-09-09T14:05:00Z', '2026-09-09T14:04:00Z'], '2026-09-10T13:00:00Z', '2026-09-09T20:00:00Z'],
    ['CN', 'combine-all-data1', 'csi300', '2026-09-08T07:00:00Z', ['2026-09-09T03:00:00Z', '2026-09-09T02:59:00Z'], '2026-09-09T08:30:00Z', '2026-09-09T07:00:00Z'],
  ]) {
    const state = { mpLedger: { [edition]: [call('2026-09-08', at(prior))] }, mpTrackRecord: { [edition]: [] } };
    runAt(node, state, open[0], { ...groundTruth(edition), [key + 'Change']: '-1.00%', ...marketAt(edition, at(open[1])) });
    assert.equal(state.mpTrackRecord[edition].length, 0, edition + ': no grade while the session trades');
    runAt(node, state, closeRun, { ...groundTruth(edition), [key + 'Change']: '-1.20%', ...marketAt(edition, at(close)) });
    assert.equal(state.mpTrackRecord[edition].length, 1, edition + ': graded on the close');
    assert.equal(state.mpTrackRecord[edition][0].actualChange, '-1.20%');
  }
});

test('a session grades one call, including sessions graded before the session field and the beta existed', () => {
  // An older entry, without a session field or a phase, already graded the Sep 9 close.
  const state = {
    mpLedger: { US: [call('2026-09-09', at('2026-09-08T20:00:00Z'))] },
    mpTrackRecord: { US: [{ priorDate: '2026-09-08', scoredDate: '2026-09-09', priorSentiment: 'Bearish', actualChange: '-1.00%', result: 'hit', marketTime: at('2026-09-09T20:00:00Z'), band: 0.25 }] },
  };
  const result = runAt('combine-all-data', state, '2026-09-10T13:00:00Z', { ...groundTruth('US'), sp500Change: '-1.00%', ...marketAt('US', at('2026-09-09T20:00:00Z')) });
  assert.equal(state.mpTrackRecord.US.length, 1);
  assert.equal(result.trackRecordAccuracy, 'Building history', 'a grade from before the beta blocks the session but is not shown');
});

// ===== W38: a call is graded only on the dated move from its own session to the next =====
// The fetch dates both closes of the benchmark's move. An unavailable move grades nothing, a later
// move never grades an older call, and a bad secondary index does not stop the benchmark's grade.
const unavailableMove = (edition, marketTime, reason) => {
  const move = datedMove(edition, marketTime), key = Object.keys(move)[0];
  return { [key]: { ...move[key], prevClose: null, status: 'unavailable', reason } };
};
const logged = () => { const lines = []; return { lines, console: { log() {}, warn() {}, error: (...args) => lines.push(args.join(' ')) } }; };

test('W38: an unavailable benchmark move grades nothing, and the next session does not catch up', () => {
  // US. Mon Dec 14, 21:00 in Kuala Lumpur: the call is formed on Friday Dec 11's close.
  const state = { mpLedger: { US: [call('2026-12-14', at('2026-12-11T21:00:00Z'))] }, mpTrackRecord: { US: [] } };
  // Tue Dec 15: Monday's close is in, but its previous session could not be confirmed.
  const monday = at('2026-12-14T21:00:00Z'), log = logged();
  runNode('combine-all-data', [{ json: { ...groundTruth('US'), sp500Change: 'N/A', sp500MarketTime: monday,
    indexSessions: unavailableMove('US', monday, 'the 2026-12-11 session is missing from the series') } }],
  { state, context: { Date: clockAt('2026-12-15T13:00:05Z'), console: log.console } });
  assert.equal(state.mpTrackRecord.US.length, 0, 'no grade from an unavailable move');
  // Wed Dec 16: Tuesday's move is dated, but it starts at Monday's session, not the call's.
  runNode('combine-all-data', [{ json: { ...groundTruth('US'), sp500Change: '-1.30%', ...marketAt('US', at('2026-12-15T21:00:00Z')) } }],
    { state, context: { Date: clockAt('2026-12-16T13:00:05Z'), console: log.console } });
  assert.equal(state.mpTrackRecord.US.length, 0, 'the call stays ungraded rather than judged on a later session');
  assert.ok(log.lines.some(line => line.includes('does not start at the call\'s session (2026-12-11)')), log.lines.join('\n'));
});

test('W38: the dated move grades its own call once, and a repeated run adds nothing', () => {
  const state = { mpLedger: { US: [call('2026-12-15', at('2026-12-14T21:00:00Z'))] }, mpTrackRecord: { US: [] } };
  const tuesday = { ...groundTruth('US'), sp500Change: '-1.30%', ...marketAt('US', at('2026-12-15T21:00:00Z')) };
  for (const now of ['2026-12-16T13:00:05Z', '2026-12-16T13:20:00Z', '2026-12-17T01:00:00Z']) runAt('combine-all-data', state, now, tuesday);
  const tr = state.mpTrackRecord.US;
  assert.equal(tr.length, 1);
  assert.deepEqual([tr[0].priorSession, tr[0].session, tr[0].actualChange, tr[0].result], ['2026-12-14', '2026-12-15', '-1.30%', 'hit']);
});

test('W38: a move without dated sessions, or dated to other sessions, grades nothing', () => {
  for (const indexSessions of [undefined, {}, { sp500: null }, unavailableMove('US', at('2026-12-15T21:00:00Z'), 'the 2026-12-15 bar disagrees with the price'),
    { sp500: { ...datedMove('US', at('2026-12-15T21:00:00Z')).sp500, prevSession: '2026-12-11' } },
    { sp500: { ...datedMove('US', at('2026-12-15T21:00:00Z')).sp500, session: '2026-12-16' } }]) {
    const state = { mpLedger: { US: [call('2026-12-15', at('2026-12-14T21:00:00Z'))] }, mpTrackRecord: { US: [] } };
    runAt('combine-all-data', state, '2026-12-16T13:00:05Z', { ...groundTruth('US'), sp500Change: '-1.30%', sp500MarketTime: at('2026-12-15T21:00:00Z'), indexSessions });
    assert.equal(state.mpTrackRecord.US.length, 0, JSON.stringify(indexSessions));
  }
});

test('W38: an unavailable secondary index does not stop the benchmark\'s grade', () => {
  // China, Wed Dec 9 16:30: the CSI 300 is dated; the SSE Composite's change could not be.
  const state = { mpLedger: { CN: [call('2026-12-08', at('2026-12-08T07:00:03Z'))] }, mpTrackRecord: { CN: [] } };
  const data = { ...groundTruth('CN'), csi300Change: '-0.45%', ...marketAt('CN', at('2026-12-09T07:00:03Z')), sseCompositeChange: 'N/A',
    _health: { status: 'OK', missing: [], suspect: [{ field: 'sseCompositeChange', check: 'session', value: 'N/A', bound: 0, reason: 'the 2026-12-08 session is missing from the series' }] } };
  data.indexSessions.sseComposite = { ...data.indexSessions.csi300, status: 'unavailable', prevClose: null, reason: 'the 2026-12-08 session is missing from the series' };
  runAt('combine-all-data1', state, '2026-12-09T08:30:05Z', data);
  const tr = state.mpTrackRecord.CN;
  assert.equal(tr.length, 1);
  assert.deepEqual([tr[0].priorSession, tr[0].session, tr[0].actualChange, tr[0].result], ['2026-12-08', '2026-12-09', '-0.45%', 'hit']);
});
