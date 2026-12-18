import test from 'node:test';
import assert from 'node:assert/strict';
import {MP_SESSIONS, EXCHANGE_OF, closeTime, csiPerf, epochAt, sessionsTo, yahooChart} from './helpers/sessions.mjs';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {runNode, groundTruth, pipeline, suffixFor} from './helpers/n8n.mjs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';

// W41 (2026-12-18): two ways a dated pair could still be wrong, and one calendar gap.
//   1. Finality: a quote stamped before the bell is not a close, however long ago the session ended.
//   2. Freshness: two consecutive dated closes are not today's change when the exchange has closed a
//      newer session since.
//   3. A year without a holiday table has no known sessions.
// Each case runs through the actual nodes with local responses: fetch, combine (grading), verification,
// the Telegram composer and the dashboard payload with its validator.
const {pair, latestSettledSession} = MP_SESSIONS;
const MINUTE = 60000;
const EDITIONS = {
  US: {fetch: 'Fetch All Market Data', benchmark: 'sp500', symbols: {'^GSPC': 'sp500', '^DJI': 'dowJones'},
    latest: '2026-12-15', run: Date.parse('2026-12-16T13:00:00Z')},
  CN: {fetch: 'Fetch All China Market Data', benchmark: 'csi300', symbols: {'000300.SS': 'csi300', '000001.SS': 'sseComposite', '399001.SZ': 'szseComponent', '^HSI': 'hangSeng'},
    latest: '2026-12-17', run: Date.parse('2026-12-17T08:30:00Z')},
};
const clockAt = now => class extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
// Yahoo's answer for one index: bars of 99 then 100 up to the session before `quoted`, an empty bar for
// `quoted` itself, and a quote of 101 stamped `secondsEarly` before that session's close.
function chartFor(symbol, quoted, secondsEarly = 0) {
  const exchange = EXCHANGE_OF[symbol], [older, base] = sessionsTo(exchange, MP_SESSIONS.previousSession(exchange, quoted), 2);
  const bars = symbol === '000300.SS' ? [[quoted, 101]] : [[older, 99], [base, 100], [quoted, null]];
  // The undated fields carry a wrong base on purpose: nothing may read them.
  return yahooChart({exchange, bars, price: 101, marketTime: closeTime(exchange, quoted) - secondsEarly, meta: {chartPreviousClose: 90, previousClose: 90}});
}
// One edition through fetch, combine, verification, Telegram and the dashboard. `quotes` gives, per
// index field, the session its quote is from and how many seconds before the close it is stamped.
async function edition(name, quotes) {
  const spec = EDITIONS[name], now = spec.run, context = {Date: clockAt(now)};
  const of = field => ({session: spec.latest, secondsEarly: 0, ...quotes[field]});
  const respond = options => {
    const url = options.url;
    if (url.includes('csindex.com.cn')) {
      const [older, base] = sessionsTo('CN', MP_SESSIONS.previousSession('CN', of('csi300').session), 2);
      return csiPerf([[older, 99], [base, 100]]);
    }
    if (!url.includes('finance.yahoo.com')) throw new Error('offline in this test');
    const symbol = decodeURIComponent(url.split('/chart/')[1].split('?')[0]), field = spec.symbols[symbol];
    if (!field) throw new Error('not part of this test');
    return chartFor(symbol, of(field).session, of(field).secondsEarly);
  };
  const fetched = (await runFetchingNode(spec.fetch, respond, undefined, now)).data;
  // An ungraded bearish call formed on the session before the benchmark quote's own session: only the
  // dated pair stands between it and a grade.
  const exchange = name === 'CN' ? 'CN' : 'US', callSession = MP_SESSIONS.previousSession(exchange, of(spec.benchmark).session);
  const state = {mpLedger: {[name]: [{date: callSession, sentiment: 'Bearish', confidence: 'High', verdict: 'PASS',
    marketTime: closeTime(exchange, callSession), claims: [], phase: 'beta'}]}, mpTrackRecord: {[name]: []}};
  const extras = groundTruth(name);
  for (const key of [spec.benchmark, spec.benchmark + 'Change', spec.benchmark + 'MarketTime', 'indexSessions', '_health']) delete extras[key];
  const combined = runNode('combine-all-data' + suffixFor(name), [{json: {...extras, ...fetched}}], {state, context})[0].json;
  const cited = Object.values(spec.symbols).map(field => field + 'Change');
  const analysis = {sentiment: 'Bullish', confidence: 'High', claims: cited.map(field => ({claim: 'The index rose.', basedOn: [field], direction: 'supports_bullish'})),
    interpretation: 'Conditions remain uncertain.', wisdom: 'Keep a margin of safety.'};
  const out = pipeline(name, analysis, {data: combined, state, context});
  return {fetched, combined, grades: state.mpTrackRecord[name], ...out, now};
}
const sessionFlags = data => (data._health.suspect || []).filter(item => item.check === 'session').map(item => item.field);
// What a reader could see of `field`: the fact handed to the AI check, the Telegram text, the dashboard.
function assertWithheld(run, field, reason) {
  assert.equal(run.fetched[field + 'Change'], 'N/A', field);
  assert.equal(run.fetched.indexSessions[field].status, 'unavailable');
  assert.match(run.fetched.indexSessions[field].reason, reason);
  assert.ok(sessionFlags(run.fetched).includes(field + 'Change'), field + ' is flagged');
  assert.ok(!(run.data._verification?.approvedClaims || run.data.claims || []).some(claim => (claim.basedOn || []).includes(field + 'Change')),
    'no approved claim cites the withheld change');
  assert.match(run.message, /DATA CHECK<\/b> — [^\n]*N\/A: the previous session's close could not be confirmed/);
  if (run.payload) {
    assert.ok(!Object.hasOwn(run.payload.facts, field + 'Change'), 'the dashboard has no figure for ' + field);
    assert.deepEqual(validateDashboardData(run.payload, {edition: run.payload.edition, now: run.now}).errors, []);
  }
}

for (const name of ['US', 'CN']) {
  const spec = EDITIONS[name], fields = Object.values(spec.symbols), exchange = name === 'CN' ? 'CN' : 'US';
  const stale = MP_SESSIONS.previousSession(exchange, spec.latest);

  test(name + ' control: a final quote of the latest closed session is published and grades the call', async () => {
    const run = await edition(name, {});
    for (const field of fields) assert.equal(run.fetched[field + 'Change'], '+1.00%', field);
    assert.deepEqual(sessionFlags(run.fetched), []);
    assert.equal(run.grades.length, 1);
    assert.equal(run.grades[0].session, spec.latest);
    assert.match(run.message, /\+1\.00%/);
    assert.doesNotMatch(run.message, /DATA CHECK/);
  });

  test(name + ' finality: a quote stamped four minutes before the close gives N/A everywhere and no grade', async () => {
    const run = await edition(name, Object.fromEntries(fields.map(field => [field, {secondsEarly: 240}])));
    for (const field of fields) assertWithheld(run, field, /last updated before the \d{4}-\d\d-\d\d close/);
    assert.equal(run.grades.length, 0);
    assert.doesNotMatch(run.message, /\+1\.00%/);
  });

  test(name + ' freshness: a correct pair from the session before the latest gives N/A everywhere and no grade', async () => {
    const run = await edition(name, Object.fromEntries(fields.map(field => [field, {session: stale}])));
    for (const field of fields) assertWithheld(run, field, /and the latest closed session is \d{4}-\d\d-\d\d/);
    assert.equal(run.grades.length, 0);
    assert.doesNotMatch(run.message, /\+1\.00%/);
  });

  test(name + ': a withheld secondary index leaves a good benchmark published and graded', async () => {
    const secondary = fields.find(field => field !== spec.benchmark);
    for (const quote of [{secondsEarly: 240}, {session: stale}]) {
      const run = await edition(name, {[secondary]: quote});
      assert.equal(run.fetched[spec.benchmark + 'Change'], '+1.00%');
      assert.deepEqual(sessionFlags(run.fetched), [secondary + 'Change']);
      assert.equal(run.grades.length, 1);
      assertWithheld(run, secondary, /./);
    }
  });

  test(name + ': a repeated run of the same session adds no second grade', async () => {
    const first = await edition(name, {});
    assert.equal(first.grades.length, 1);
    const context = {Date: clockAt(spec.run)};
    runNode('combine-all-data' + suffixFor(name), [{json: first.combined}], {state: first.state, context});
    assert.equal(first.state.mpTrackRecord[name].length, 1, 'the same session grades once');
  });
}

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

// W42: the China edition of Friday 18 December 2026, published by the code before the fix. Shanghai,
// Shenzhen and Hong Kong were measured from the 16 December close. Official closes: SSE, SZSE and
// China Securities Index (read 2026-12-18); the Hang Seng's from Yahoo's dated bars, HKEX pending.
test('W42, China 18 Dec 2026: measured from 17 December, Shanghai rose 0.10%', async () => {
  const closes = {
    '000300.SS': {'2026-12-16': 3995.2, '2026-12-17': 3992.54, '2026-12-18': 3990.7},
    '000001.SS': {'2026-12-16': 3622.14, '2026-12-17': 3616.04, '2026-12-18': 3619.74},
    '399001.SZ': {'2026-12-16': 10806.19, '2026-12-17': 10813.23, '2026-12-18': 10722.55},
    '^HSI': {'2026-12-16': 21956.81, '2026-12-17': 21872.67, '2026-12-18': 22006.64},
  };
  const now = Date.parse('2026-12-18T08:30:00Z');
  const respond = options => {
    const url = options.url;
    if (url.includes('csindex.com.cn')) return csiPerf([['2026-12-16', 3995.2], ['2026-12-17', 3992.54]]);
    if (!url.includes('finance.yahoo.com')) throw new Error('offline in this test');
    const symbol = decodeURIComponent(url.split('/chart/')[1].split('?')[0]), own = closes[symbol];
    if (!own) throw new Error('not part of this test');
    const exchange = EXCHANGE_OF[symbol];
    const bars = symbol === '000300.SS' ? [['2026-12-18', own['2026-12-18']]] : [['2026-12-16', own['2026-12-16']], ['2026-12-17', own['2026-12-17']], ['2026-12-18', null]];
    // The undated field as it was that day: the 16 December close.
    return yahooChart({exchange, bars, price: own['2026-12-18'], marketTime: closeTime(exchange, '2026-12-18') + 24, meta: {chartPreviousClose: own['2026-12-16']}});
  };
  const {data} = await runFetchingNode('Fetch All China Market Data', respond, undefined, now);
  assert.deepEqual([data.csi300Change, data.sseCompositeChange, data.szseComponentChange, data.hangSengChange], ['-0.05%', '+0.10%', '-0.84%', '+0.61%']);
  for (const field of ['csi300', 'sseComposite', 'szseComponent', 'hangSeng']) {
    assert.deepEqual([data.indexSessions[field].status, data.indexSessions[field].session, data.indexSessions[field].prevSession], ['ok', '2026-12-18', '2026-12-17'], field);
  }
});
