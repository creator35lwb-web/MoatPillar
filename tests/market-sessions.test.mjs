import test from 'node:test';
import assert from 'node:assert/strict';
import {MP_SESSIONS, closeTime, epochAt, yahooChart} from './helpers/sessions.mjs';

// W38/W39: a daily index change needs two dated, final closes of consecutive sessions of the index's
// own exchange. These tests hold the calendar and each way a pair can fail.
const {pair, previousSession, isSession, csiBars, yahooBars, evidence, flag, HOLIDAYS, EARLY} = MP_SESSIONS;
const MINUTE = 60000;
// The rules run in their own context, as in the Code nodes; compare their objects as plain data.
const plain = value => JSON.parse(JSON.stringify(value));
// The pair for `session`: the price stamped at its close (or at `marketTime`), measured 16 minutes after
// the close (or at `now`), against `list` of [day, close] bars.
function pairAt({exchange = 'US', session, price = 105, list, marketTime, now}) {
  return pair({exchange, price, marketTime: marketTime ?? closeTime(exchange, session),
    bars: list.map(([date, close]) => ({date, close})), now: now ?? closeTime(exchange, session) * 1000 + 16 * MINUTE});
}
const ok = (result, session, prevSession, change) => {
  assert.equal(result.reason, '', 'no reason for an available change');
  assert.deepEqual([result.ok, result.session, result.prevSession, result.change], [true, session, prevSession, change]);
};
const unavailable = (result, reason) => {
  assert.deepEqual([result.ok, result.change, result.pct], [false, 'N/A', null]);
  assert.equal(result.reason, reason);
};

test('the holiday tables list real weekdays, in order, once each, and short days are sessions', () => {
  for (const [exchange, years] of Object.entries(HOLIDAYS)) {
    for (const [year, days] of Object.entries(years)) {
      assert.deepEqual([...days].sort(), plain(days), exchange + ' ' + year + ' in order');
      assert.equal(new Set(days).size, days.length, exchange + ' ' + year + ' once each');
      for (const day of days) {
        const iso = year + '-' + day;
        assert.ok(![0, 6].includes(new Date(iso + 'T12:00:00Z').getUTCDay()), iso + ' is a weekday');
        assert.equal(isSession(exchange, iso), false, iso + ' is closed');
      }
    }
  }
  for (const [exchange, years] of Object.entries(EARLY)) {
    for (const [year, days] of Object.entries(years)) for (const day of days) assert.ok(isSession(exchange, year + '-' + day), exchange + ' ' + year + '-' + day);
  }
  assert.equal(HOLIDAYS.US[2026].length, 10);
  for (const bad of ['2026-02-30', '2026-01-99', '20261214', '', null, undefined]) assert.equal(isSession('CN', bad), false, String(bad));
});

test('the previous session skips weekends and each exchange\'s own holidays', () => {
  for (const [exchange, day, expected] of [
    ['US', '2026-12-14', '2026-12-11'], ['US', '2026-11-27', '2026-11-25'], ['US', '2026-12-28', '2026-12-24'],
    ['US', '2027-01-04', '2026-12-31'], ['US', '2027-01-19', '2027-01-15'], ['US', '2026-09-08', '2026-09-04'],
    ['CN', '2026-10-08', '2026-09-30'], ['CN', '2026-02-24', '2026-02-13'], ['CN', '2027-02-15', '2027-02-04'], ['CN', '2026-05-06', '2026-04-30'],
    ['HK', '2026-04-08', '2026-04-02'], ['HK', '2026-02-20', '2026-02-16'], ['HK', '2026-12-28', '2026-12-24'],
    // Split holidays: Chung Yeung closes Hong Kong, not the mainland; Golden Week closes the mainland, not Hong Kong.
    ['HK', '2026-10-20', '2026-10-16'], ['CN', '2026-10-20', '2026-10-19'], ['HK', '2026-10-05', '2026-10-02'], ['CN', '2026-10-05', '2026-09-30'],
  ]) assert.equal(previousSession(exchange, day), expected, exchange + ' ' + day);
});

test('a change is measured from the previous session\'s dated close, with the latest bar final, empty or absent', () => {
  const list = [['2026-12-10', 98], ['2026-12-11', 99], ['2026-12-14', 100]];
  for (const latest of [[['2026-12-15', 105]], [['2026-12-15', null]], []]) {
    ok(pairAt({session: '2026-12-15', list: [...list, ...latest]}), '2026-12-15', '2026-12-14', '+5.00%');
  }
  const result = pairAt({session: '2026-12-15', price: 99, list});
  assert.deepEqual([result.close, result.prevClose, result.change], [99, 100, '-1.00%']);
  assert.ok(Math.abs(result.pct + 1) < 1e-12);
});

test('a session missing from the series makes the change unavailable; a holiday the table explains does not', () => {
  unavailable(pairAt({session: '2026-12-15', list: [['2026-12-10', 98], ['2026-12-11', 100]]}), 'the 2026-12-14 session is missing from the series');
  ok(pairAt({session: '2026-11-27', list: [['2026-11-24', 98], ['2026-11-25', 100]]}), '2026-11-27', '2026-11-25', '+5.00%');
  ok(pairAt({exchange: 'CN', session: '2026-10-08', list: [['2026-09-29', 98], ['2026-09-30', 100]]}), '2026-10-08', '2026-09-30', '+5.00%');
  unavailable(pairAt({session: '2026-12-15', list: []}), 'no earlier session in the series');
  // A year without a table has no known sessions (W41).
  unavailable(pairAt({exchange: 'CN', session: '2028-01-04', list: [['2027-12-30', 99], ['2027-12-31', 100]]}), 'no holiday table for 2028');
});

test('a session that has not settled, or a quote from before its close, gives no change', () => {
  const list = [['2026-12-14', 100]];
  const close = closeTime('US', '2026-12-15') * 1000;
  unavailable(pairAt({session: '2026-12-15', list, now: close + 10 * MINUTE}), 'the 2026-12-15 session has not closed yet');
  unavailable(pairAt({session: '2026-12-15', list, now: close - 3 * 60 * MINUTE}), 'the 2026-12-15 session has not closed yet');
  ok(pairAt({session: '2026-12-15', list, now: close + 15 * MINUTE}), '2026-12-15', '2026-12-14', '+5.00%');
  unavailable(pairAt({session: '2026-12-15', list, marketTime: epochAt('US', '2026-12-15', '14:00')}), 'the price was last updated before the 2026-12-15 close');
  // W41: four minutes before the bell is not a close.
  unavailable(pairAt({session: '2026-12-15', list, marketTime: epochAt('US', '2026-12-15', '15:56')}), 'the price was last updated before the 2026-12-15 close');
  ok(pairAt({session: '2026-12-15', list, marketTime: epochAt('US', '2026-12-15', '16:00')}), '2026-12-15', '2026-12-14', '+5.00%');
  unavailable(pairAt({session: '2026-12-12', list: [['2026-12-11', 100]], marketTime: epochAt('US', '2026-12-12', '16:00')}), 'the price is dated 2026-12-12, not a trading session');
  unavailable(pairAt({session: '2026-11-26', list: [['2026-11-25', 100]], marketTime: epochAt('US', '2026-11-26', '16:00')}), 'the price is dated 2026-11-26, not a trading session');
});

test('the close is 16:00 in New York in both seasons, and the run\'s hour moves with daylight saving', () => {
  // Summer: 16:00 EDT is 20:00 UTC. Winter: 20:00 UTC is 15:00 EST, an hour before the close.
  assert.equal(closeTime('US', '2026-10-30'), Date.parse('2026-10-30T20:00:00Z') / 1000);
  assert.equal(closeTime('US', '2026-11-02'), Date.parse('2026-11-02T21:00:00Z') / 1000);
  const list = [['2026-10-29', 98], ['2026-10-30', 100]];
  unavailable(pairAt({session: '2026-11-02', list, marketTime: Date.parse('2026-11-02T20:00:00Z') / 1000}), 'the price was last updated before the 2026-11-02 close');
  // The scheduled US run, 21:00 in Kuala Lumpur, is 08:00 EST or 09:00 EDT: before the opening either way.
  ok(pairAt({session: '2026-11-02', list, now: Date.parse('2026-11-03T13:00:00Z')}), '2026-11-02', '2026-10-30', '+5.00%');
  ok(pairAt({session: '2026-03-09', list: [['2026-03-06', 100]], now: Date.parse('2026-03-10T13:00:00Z')}), '2026-03-09', '2026-03-06', '+5.00%');
});

test('shortened sessions settle after their early close', () => {
  const list = [['2026-11-25', 100]];
  const early = closeTime('US', '2026-11-27');
  assert.equal(early, epochAt('US', '2026-11-27', '13:00'));
  ok(pairAt({session: '2026-11-27', list, now: early * 1000 + 20 * MINUTE}), '2026-11-27', '2026-11-25', '+5.00%');
  unavailable(pairAt({session: '2026-11-27', list, now: early * 1000 + 10 * MINUTE}), 'the 2026-11-27 session has not closed yet');
  unavailable(pairAt({session: '2026-11-27', list, marketTime: epochAt('US', '2026-11-27', '12:30')}), 'the price was last updated before the 2026-11-27 close');
  // Hong Kong has no afternoon session on Christmas Eve; the China run at 16:30 sees a final noon close.
  ok(pairAt({exchange: 'HK', session: '2026-12-24', list: [['2026-12-23', 100]], now: Date.parse('2026-12-24T08:30:00Z')}), '2026-12-24', '2026-12-23', '+5.00%');
});

// No step asks for this at present (W80). It dates what was published around a close, for the brief that shows one (W77).
test('a session was due to close at the bell, however late its closing print comes', () => {
  const due = (exchange, day, clock, seconds = 0) => new Date(MP_SESSIONS.scheduledClose(exchange, epochAt(exchange, day, clock) + seconds)).toISOString();
  assert.equal(due('US', '2026-12-23', '16:26'), '2026-12-23T21:00:00.000Z');
  assert.equal(due('US', '2026-11-27', '13:15'), '2026-11-27T18:00:00.000Z');
  assert.equal(due('CN', '2026-12-15', '15:00', 24), '2026-12-15T07:00:00.000Z');
  // A quote from before the bell counts with its own time. Without a time there is no close, and nothing came after it.
  assert.equal(due('US', '2026-12-23', '14:00'), '2026-12-23T19:00:00.000Z');
  for (const none of [undefined, null, 0, 'yesterday']) assert.equal(MP_SESSIONS.scheduledClose('US', none), Infinity);
});

test('a weekend repeats the same pair on Saturday, Sunday and Monday runs', () => {
  const list = [['2026-12-09', 97], ['2026-12-10', 98], ['2026-12-11', null]];
  const runs = ['2026-12-12T13:00:00Z', '2026-12-13T13:00:00Z', '2026-12-14T13:00:00Z']
    .map(now => pairAt({session: '2026-12-11', price: 101, list, now: Date.parse(now)}));
  for (const result of runs) ok(result, '2026-12-11', '2026-12-10', '+3.06%');
});

test('a newer close, a conflicting bar, or a disagreeing latest bar makes the change unavailable', () => {
  unavailable(pairAt({session: '2026-12-15', list: [['2026-12-14', 100], ['2026-12-16', 104]]}), 'the series has a newer close (2026-12-16) than the price');
  ok(pairAt({session: '2026-12-15', list: [['2026-12-14', 100], ['2026-12-16', null]]}), '2026-12-15', '2026-12-14', '+5.00%');
  unavailable(pairAt({session: '2026-12-15', list: [['2026-12-14', 100], ['2026-12-14', 101]]}), 'two different bars for 2026-12-14');
  for (const twice of [[100, 100], [null, 100], [100, null]]) {
    ok(pairAt({session: '2026-12-15', list: twice.map(close => ['2026-12-14', close])}), '2026-12-15', '2026-12-14', '+5.00%');
  }
  unavailable(pairAt({session: '2026-12-15', list: [['2026-12-14', 100], ['2026-12-15', 104.9]]}), 'the 2026-12-15 bar disagrees with the price');
  ok(pairAt({session: '2026-12-15', list: [['2026-12-14', 100], ['2026-12-15', 105.005]]}), '2026-12-15', '2026-12-14', '+5.00%');
});

test('a bar on a closed day stops the change unless it is empty', () => {
  unavailable(pairAt({session: '2026-11-27', list: [['2026-11-25', 99], ['2026-11-26', 100]]}), 'a bar on 2026-11-26, not a trading session');
  ok(pairAt({session: '2026-11-27', list: [['2026-11-25', 100], ['2026-11-26', null]]}), '2026-11-27', '2026-11-25', '+5.00%');
});

test('an empty or implausible previous close gives no change', () => {
  for (const close of [null, undefined, 0, -1, Number.NaN, '100']) {
    unavailable(pairAt({session: '2026-12-15', list: [['2026-12-11', 99], ['2026-12-14', close]]}), 'the 2026-12-14 close is empty');
  }
  for (const [close, change] of [[52.5, 'N/A'], [52.6, '+99.62%'], [209.9, '-49.98%'], [210, 'N/A'], [0.0002050505, 'N/A']]) {
    assert.equal(pairAt({session: '2026-12-15', list: [['2026-12-14', close]]}).change, change, String(close));
  }
});

test('the pairing never throws and always says why', () => {
  for (const args of [null, undefined, {}, {exchange: 'XX', price: 1, marketTime: 1, bars: [], now: 0},
    {exchange: 'US', price: '105', marketTime: closeTime('US', '2026-12-15'), bars: [], now: Date.now()},
    {exchange: 'US', price: 105, marketTime: Number.NaN, bars: [], now: Date.now()},
    {exchange: 'US', price: 105, marketTime: 1e13, bars: [], now: Date.now()},
    {exchange: 'US', price: 105, marketTime: closeTime('US', '2026-12-15'), bars: 'bars', now: Date.parse('2026-12-16T13:00:00Z')},
    {exchange: 'US', price: 105, marketTime: closeTime('US', '2026-12-15'), bars: [null, 7, {date: '2026-12-14'}], now: Date.parse('2026-12-16T13:00:00Z')}]) {
    const result = pair(args);
    assert.equal(result.ok, false);
    assert.equal(result.change, 'N/A');
    assert.ok(typeof result.reason === 'string' && result.reason.length > 0, JSON.stringify(args));
  }
});

test('Yahoo bars are dated on the exchange\'s calendar and China Securities Index rows count once, on sessions only', () => {
  const chart = yahooChart({exchange: 'HK', bars: [['2026-12-16', 100.5], ['2026-12-17', null]], price: 101, marketTime: closeTime('HK', '2026-12-17')});
  assert.deepEqual(plain(yahooBars(chart.chart.result[0], 'HK')), [{date: '2026-12-16', close: 100.5}, {date: '2026-12-17', close: null}]);
  assert.deepEqual(plain(yahooBars({timestamp: [-1, 'x', 1e14], indicators: {quote: [{close: [1, 2, 3]}]}}, 'US').map(bar => bar.date)), [null, null, null]);
  assert.deepEqual(plain(yahooBars(null, 'US')), []);
  // The first row of an answer repeats the Oct 8 session under the request's start date, Oct 1, a holiday.
  const rows = [['20261001', 101.5], ['20261008', 101.5], ['20261009', 102], ['20261012', 100.25]].map(([tradeDate, close]) => ({tradeDate, indexCode: '000300', close}));
  assert.deepEqual(plain(csiBars({code: '200', data: rows})), [{date: '2026-10-08', close: 101.5}, {date: '2026-10-09', close: 102}, {date: '2026-10-12', close: 100.25}]);
  assert.deepEqual(plain(csiBars({data: [{tradeDate: '20260230', close: 1}, {tradeDate: 'x', close: 2}, null]})), []);
  assert.deepEqual(plain(csiBars(null)), []);
});

test('the evidence and the flag carry the dated pair and the reason, never a number for an unavailable change', () => {
  const good = pairAt({session: '2026-12-15', list: [['2026-12-14', 100]]});
  assert.deepEqual(plain(evidence(good, 'source')), {session: '2026-12-15', close: 105, prevSession: '2026-12-14', prevClose: 100, status: 'ok', reason: '', source: 'source'});
  const bad = pairAt({session: '2026-12-15', list: [['2026-12-11', 100]]});
  assert.deepEqual(plain(evidence(bad, 'source')), {session: '2026-12-15', close: 105, prevSession: '2026-12-14', prevClose: null, status: 'unavailable',
    reason: 'the 2026-12-14 session is missing from the series', source: 'source'});
  assert.deepEqual(plain(flag('sp500Change', bad)), {field: 'sp500Change', check: 'session', value: 'N/A', bound: 0, reason: 'the 2026-12-14 session is missing from the series'});
  assert.equal(flag('sp500Change', {reason: 'x'.repeat(400)}).reason.length, 160);
  assert.equal(flag('sp500Change', {}).reason, 'not confirmed');
});
