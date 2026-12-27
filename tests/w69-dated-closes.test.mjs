import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {MP_SESSIONS} from './helpers/sessions.mjs';

// W69: VIX, gold, oil, the dollar and Bitcoin are published from the dated closes of the same two US sessions
// as the S&P 500. The bars are Yahoo's own, read on 2026-12-27 (tests/fixtures/w69/yahoo-bars.json).
const {charts} = JSON.parse(readFileSync(new URL('./fixtures/w69/yahoo-bars.json', import.meta.url), 'utf8'));
const at = iso => Date.parse(iso);
const symbolOf = url => decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
// Yahoo as it stood at `now`: no bar opened later than the run, and the contract's name in the quote.
function yahooAt(now, change = {}) {
  return ({url}) => {
    if (!url.includes('finance.yahoo.com')) throw new Error('not part of this test');
    const symbol = symbolOf(url), chart = charts[symbol];
    if (!chart) throw new Error('not part of this test');
    const bars = (change[symbol]?.bars ?? chart.bars).filter(([t]) => t * 1000 <= now);
    return {chart: {result: [{
      meta: {regularMarketPrice: chart.price, regularMarketTime: chart.marketTime, chartPreviousClose: chart.price, shortName: change[symbol]?.shortName ?? chart.shortName},
      timestamp: bars.map(([t]) => t), indicators: {quote: [{close: bars.map(([, close]) => close)}]},
    }]}};
  };
}
const run = (edition, iso, change) => runFetchingNode(edition === 'US' ? 'Fetch All Market Data' : 'Fetch All China Market Data', yahooAt(at(iso), change), undefined, at(iso));
const without = (symbol, day) => ({[symbol]: {bars: charts[symbol].bars.map(([t, close]) => [t, new Date(t * 1000).toISOString().startsWith(day) ? null : close])}});
const FIVE = ['vix', 'gold', 'oil', 'dxy', 'btc'];
const shown = data => Object.fromEntries(FIVE.map(key => [key, [data[key], data[key + 'Change']]]));
const flagOf = (data, field) => (data._health.suspect || []).find(item => item.field === field);

test('the Christmas briefs: each line shows the 24 December close against the 23 December close', async () => {
  // 25, 26 and 27 December, 21:00 in Malaysia. The first two were published with +0.00% on four of these lines.
  for (const night of ['2026-12-25', '2026-12-26', '2026-12-27']) {
    const {data} = await run('US', night + 'T13:00:00Z');
    assert.deepEqual(shown(data), {vix: ['14.82', '-5.48%'], gold: ['$3651.50', '+0.91%'], oil: ['$80.63', '-0.81%'],
      dxy: ['106.06', '-0.29%'], btc: ['$49,187', '+4.66%']}, night);
    for (const key of FIVE) {
      const {session, prevSession, status} = data.indexSessions[key];
      assert.deepEqual([session, prevSession, status], ['2026-12-24', '2026-12-23', 'ok'], key);
    }
    assert.equal(data.indexSessions.gold.source, 'Yahoo Finance GCG27.CMX daily bars', 'the evidence names the contract');
  }
});

test('an ordinary evening shows the finished session, not the morning\'s quote', async () => {
  // 22 December: VIX was published as 17.70 and +1.78%, a live quote measured from Friday's close.
  const {data} = await run('US', '2026-12-22T13:05:00Z');
  assert.deepEqual([data.vix, data.vixChange], ['17.00', '-2.24%']);
  assert.equal(data.indexSessions.vix.prevSession, '2026-12-18');
});

test('gold and oil compare one futures contract with itself when Yahoo\'s series changes contract', async () => {
  const change = (symbol, day) => {
    const closes = Object.fromEntries(charts[symbol].bars.map(([t, close]) => [new Date(t * 1000).toISOString().slice(0, 10), close]));
    return ((closes[day] / closes[MP_SESSIONS.previousSession('US', day)] - 1) * 100).toFixed(2);
  };
  const gold = (await run('US', '2026-12-01T13:00:00Z')).data, oil = (await run('US', '2026-12-23T13:00:00Z')).data;
  assert.equal(change('GC=F', '2026-11-30'), '0.72', 'across the switch Yahoo\'s series reads a rise');
  assert.deepEqual([gold.gold, gold.goldChange], ['$3665.80', '-0.07%']);
  assert.equal(change('CL=F', '2026-12-22'), '2.93');
  assert.deepEqual([oil.oil, oil.oilChange], ['$84.34', '+3.27%']);
});

test('the China edition shows the same gold close as the US edition of that day', async () => {
  const china = (await run('CN', '2026-12-25T08:30:00Z')).data, us = (await run('US', '2026-12-25T13:00:00Z')).data;
  assert.deepEqual([china.gold, china.goldChange], ['$3,651.50', '+0.91%']);
  assert.equal(china.goldChange, us.goldChange);
  assert.deepEqual(china.indexSessions.gold, us.indexSessions.gold);
});

test('a missing previous close keeps the level and withholds the change; a missing latest close withholds both', async () => {
  const before = (await run('US', '2026-12-25T13:00:00Z', without('^VIX', '2026-12-23'))).data;
  assert.deepEqual([before.vix, before.vixChange], ['14.82', 'N/A']);
  assert.deepEqual(flagOf(before, 'vixChange'), {field: 'vixChange', check: 'session', value: 'N/A', bound: 0, reason: 'the 2026-12-23 close is missing'});
  const latest = (await run('US', '2026-12-25T13:00:00Z', without('DX-Y.NYB', '2026-12-24'))).data;
  assert.deepEqual([latest.dxy, latest.dxyChange], ['N/A', 'N/A'], 'the morning\'s quote never stands in for the close');
  assert.equal(flagOf(latest, 'dxyChange').reason, 'the 2026-12-24 close is missing');
  assert.deepEqual([latest.vix, latest.gold], ['14.82', '$3651.50'], 'the other lines stand');
});

test('a contract name that cannot be read gives no gold figure and is reported', async () => {
  for (const shortName of ['Gold', 'Gold Fev 27', '', null]) {
    const {data, requested} = await run('US', '2026-12-25T13:00:00Z', {'GC=F': {shortName}});
    if (shortName === null) { assert.equal(data.gold, '$3651.50'); continue; }     // null keeps the fixture's own name
    assert.deepEqual([data.gold, data.goldChange], ['N/A', 'N/A'], String(shortName));
    assert.ok(data._health.failed.some(f => f.source === 'Gold' && f.msg.includes('GC=F could not be read')));
    assert.ok(!requested.some(r => r.url.includes('.CMX')));
  }
});

// The rule itself.
const bars = (...closes) => closes.map(([date, close]) => ({date, close}));
const closes = (iso, list) => ({...MP_SESSIONS.closes({bars: list, now: at(iso)})});
const PAIR = bars(['2026-12-22', 80], ['2026-12-23', 100]);

test('the rule reads the latest closed US session once its date has ended everywhere', () => {
  assert.equal(closes('2026-12-24T13:00:00Z', PAIR).change, '+25.00%');
  const early = closes('2026-12-23T22:00:00Z', PAIR);      // 17:00 in New York; Bitcoin's day has two hours left
  assert.deepEqual([early.ok, early.close, early.reason], [false, null, 'the 2026-12-23 day has not ended yet']);
  assert.equal(closes('2026-12-24T00:00:00Z', PAIR).ok, true);
});

test('only the two days count: weekend, holiday and live bars change nothing, two closes for one day stop it', () => {
  const extra = bars(['2026-12-24', 55], ['2026-12-24', 56], ['2026-12-20', null]);
  assert.equal(closes('2026-12-24T13:00:00Z', [...PAIR, ...extra]).change, '+25.00%');
  assert.equal(closes('2026-12-24T13:00:00Z', [...PAIR, ...bars(['2026-12-23', 101])]).reason, 'two different bars for 2026-12-23');
  // Thanksgiving: Cboe printed a VIX on 26 November; Friday is still measured from Wednesday, as the S&P 500 is.
  assert.equal(closes('2026-11-28T13:00:00Z', bars(['2026-11-25', 20], ['2026-11-26', 40], ['2026-11-27', 22])).change, '+10.00%');
});

test('VIX can more than double in a day; a broken close cannot pass', () => {
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 17.31], ['2026-12-23', 37.32])).change, '+115.60%');
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 0.0002], ['2026-12-23', 37.32])).reason, 'the 2026-12-22 close is implausible');
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 80], ['2026-12-23', -37.63])).change, 'N/A');
});

test('the rule never throws, and a year without a holiday table gives no change', () => {
  for (const args of [undefined, {}, {bars: null, now: NaN}, {bars: [null, 3], now: at('2026-12-24T13:00:00Z')}]) {
    const result = MP_SESSIONS.closes(args);
    assert.equal(result.change, 'N/A'); assert.ok(result.reason);
  }
  assert.equal(closes('2028-01-06T13:00:00Z', PAIR).reason, 'no holiday table for the year of the run');
});
