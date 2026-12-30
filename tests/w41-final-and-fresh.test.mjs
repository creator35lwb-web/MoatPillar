import test from 'node:test';
import assert from 'node:assert/strict';
import {MP_SESSIONS, closeTime, epochAt} from './helpers/sessions.mjs';

// W41 (2026-12-18): two ways a dated pair could still be wrong, and one calendar gap.
//   1. Finality: a quote stamped before the bell is not a close, however long ago the session ended.
//   2. Freshness: two consecutive dated closes are not today's change when the exchange has closed a
//      newer session since.
//   3. A year without a holiday table has no known sessions.
// Since W80 the briefs show no index, so these rules rest. They stay for the day a source that may be shown is found.
const {pair, latestSettledSession} = MP_SESSIONS;
const MINUTE = 60000;

test('the pairing itself: the bell is the earliest final stamp, on full and shortened days', () => {
  const at = (exchange, session, hhmm, now) => pair({exchange, price: 101, marketTime: epochAt(exchange, session, hhmm),
    bars: [{date: MP_SESSIONS.previousSession(exchange, session), close: 100}], now: now ?? (closeTime(exchange, session) * 1000 + 16 * MINUTE)});
  for (const [exchange, session, early, final] of [['US', '2026-12-15', '15:59', '16:00'], ['CN', '2026-12-17', '14:59', '15:00'],
    ['HK', '2026-12-17', '15:59', '16:00'], ['US', '2026-12-24', '12:59', '13:00'], ['HK', '2026-12-24', '11:59', '12:00']]) {
    assert.equal(at(exchange, session, early).reason, 'the price was last updated before the ' + session + ' close', exchange + ' ' + session);
    assert.equal(at(exchange, session, final).change, '+1.00%', exchange + ' ' + session);
  }
  // A full-day close time on a shortened day is after its early bell: final.
  assert.equal(at('US', '2026-12-24', '16:00', Date.parse('2026-12-24T22:00:00Z')).ok, true);
});

test('the latest closed session follows each exchange through weekends, holidays, short days and both seasons', () => {
  const cases = [
    ['US', '2026-12-16T13:00:00Z', '2026-12-15'],   // the US run, 08:00 in New York, before the opening
    ['US', '2026-12-19T13:00:00Z', '2026-12-18'],   // Saturday
    ['US', '2026-12-21T13:00:00Z', '2026-12-18'],   // Monday before the opening
    ['US', '2026-12-28T13:00:00Z', '2026-12-24'],   // after Christmas (Friday closed) and the weekend
    ['US', '2026-12-24T18:10:00Z', '2026-12-23'],   // 13:10 on the short day: not settled
    ['US', '2026-12-24T18:15:00Z', '2026-12-24'],   // 13:15: settled
    ['US', '2026-07-01T13:00:00Z', '2026-06-30'],   // summer time, 09:00 in New York
    ['CN', '2026-12-17T08:30:00Z', '2026-12-17'],   // the China run, 16:30 in Shanghai
    ['CN', '2026-12-17T07:10:00Z', '2026-12-16'],   // 15:10: not settled
    ['CN', '2026-10-08T03:00:00Z', '2026-09-30'],   // the morning after National Day week (Sept 30 the last session)
    ['HK', '2026-12-17T08:30:00Z', '2026-12-17'],   // 16:30 in Hong Kong, closed at 16:00
    ['HK', '2026-12-17T08:10:00Z', '2026-12-16'],   // 16:10: not settled
    ['HK', '2026-12-25T08:30:00Z', '2026-12-24'],   // Christmas Day, after the half day
    ['HK', '2026-10-01T08:30:00Z', '2026-09-30'],   // a split holiday: Hong Kong closed one day, Shanghai seven
  ];
  for (const [exchange, now, expected] of cases) assert.equal(latestSettledSession(exchange, Date.parse(now)), expected, exchange + ' ' + now);
});

test('freshness keeps a weekend\'s repeat and a holiday\'s older pair, and refuses a pair one session behind', () => {
  const list = [{date: '2026-12-10', close: 100}];
  const friday = now => pair({exchange: 'US', price: 101, marketTime: closeTime('US', '2026-12-11'), bars: list, now: Date.parse(now)});
  for (const now of ['2026-12-12T13:00:00Z', '2026-12-13T13:00:00Z', '2026-12-14T13:00:00Z']) assert.equal(friday(now).change, '+1.00%', now);
  assert.equal(friday('2026-12-15T13:00:00Z').reason, 'the price is from 2026-12-11, and the latest closed session is 2026-12-14');
  // Hong Kong closed on Oct 1 while the China edition runs: its Sept 30 pair is still its latest.
  const hk = pair({exchange: 'HK', price: 101, marketTime: closeTime('HK', '2026-09-30'), bars: [{date: '2026-09-29', close: 100}], now: Date.parse('2026-10-01T08:30:00Z')});
  assert.equal(hk.change, '+1.00%');
});

test('a year without a holiday table gives no change, for the quote, its base or the run', () => {
  const at = (session, base, now) => pair({exchange: 'US', price: 101, marketTime: epochAt('US', session, '16:00'), bars: [{date: base, close: 100}], now: Date.parse(now)});
  assert.equal(at('2028-01-18', '2028-01-14', '2028-01-19T13:00:00Z').reason, 'no holiday table for 2028');
  // 2028-01-17 is a NYSE holiday no table lists: it must not pass as a session.
  assert.equal(at('2028-01-17', '2028-01-14', '2028-01-18T13:00:00Z').reason, 'no holiday table for 2028');
  assert.equal(MP_SESSIONS.isSession('US', '2028-01-18'), false);
  assert.equal(MP_SESSIONS.isSession('US', '2025-12-31'), false);
  // The last session of the covered range still pairs within the range.
  assert.equal(at('2027-12-31', '2027-12-30', '2028-01-01T13:00:00Z').reason, 'no holiday table for the year of the run');
  assert.equal(pair({exchange: 'US', price: 101, marketTime: epochAt('US', '2026-01-02', '16:00'), bars: [{date: '2025-12-31', close: 100}],
    now: Date.parse('2026-01-03T13:00:00Z')}).reason, 'no holiday table for the previous session');
});
