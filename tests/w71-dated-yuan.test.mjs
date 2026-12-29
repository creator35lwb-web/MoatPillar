import test from 'node:test';
import assert from 'node:assert/strict';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {epochAt, yuanChart} from './helpers/sessions.mjs';
import {groundTruth, pipeline, validAnalysis} from './helpers/n8n.mjs';

// W71: the yuan's line is its price at 16:00 in Shanghai on the latest closed session, and the change since 16:00
// on the session before. Until then the change came from Yahoo's undated previous close, and from 1 to 29 December
// 2026 the China brief named the wrong direction on 5 of 21 days.
// Yahoo's half-hour prices of the yuan at 16:00, read on 2026-12-29.
const AT_FOUR = [['2026-12-09', 6.6754], ['2026-12-10', 6.6699], ['2026-12-11', 6.6777], ['2026-12-14', 6.6858], ['2026-12-15', 6.6986],
  ['2026-12-16', 6.7103], ['2026-12-17', 6.7134], ['2026-12-18', 6.7024], ['2026-12-21', 6.7069], ['2026-12-22', 6.7077],
  ['2026-12-23', 6.7034], ['2026-12-24', 6.6801], ['2026-12-25', 6.6822], ['2026-12-28', 6.6825], ['2026-12-29', 6.6722]];
const upTo = day => AT_FOUR.filter(([date]) => date <= day);

// The China fetch at `hhmm` in Shanghai on `day`, with only the yuan's chart answering.
async function yuanOn(day, hhmm = '16:30', prices = upTo(day), live) {
  const now = epochAt('CN', day, hhmm) * 1000;
  const {data, requested} = await runFetchingNode('Fetch All China Market Data', ({url}) => {
    if (url.includes('CNY%3DX')) return yuanChart(prices, live);
    throw new Error('not part of this test');
  }, undefined, now);
  return {data, request: requested.find(({url}) => url.includes('CNY%3DX')), flag: (data._health.suspect || []).find(item => item.field === 'usdCnyChange')};
}
const line = ({data}) => [data.usdCny, data.usdCnyChange];
// The italic note under the China brief's market table for a given change.
const noteFor = change => /<i>(Yuan [^<]*)<\/i>/.exec(pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), usdCny: '6.6722', usdCnyChange: change}}).message)?.[1] ?? null;

test('the five December briefs that named the wrong direction', async () => {
  const cases = {
    '2026-12-10': ['6.6699', '-0.08%', 'stronger'],   // the brief printed +0.10%, weaker
    '2026-12-11': ['6.6777', '+0.12%', 'weaker'],     // -0.00%, stronger
    '2026-12-18': ['6.7024', '-0.16%', 'stronger'],   // +0.07%, weaker
    '2026-12-23': ['6.7034', '-0.06%', 'stronger'],   // +0.12%, weaker
    '2026-12-29': ['6.6722', '-0.15%', 'stronger'],   // +0.00%, weaker
  };
  for (const [day, [level, change, word]] of Object.entries(cases)) {
    const run = await yuanOn(day);
    assert.deepEqual(line(run), [level, change], day);
    assert.equal(noteFor(change), 'Yuan ' + word + ' against the dollar', day);
    assert.equal(run.flag, undefined, day);
  }
});

test('one request for a month of half hours, and both dates on record', async () => {
  const {data, request} = await yuanOn('2026-12-29');
  assert.match(request.url, /\/chart\/CNY%3DX\?interval=30m&range=1mo$/);
  assert.deepEqual(data.indexSessions.usdCny, {session: '2026-12-29', close: 6.6722, prevSession: '2026-12-28', prevClose: 6.6825, status: 'ok', reason: '',
    source: 'Yahoo Finance CNY=X half-hour prices, 16:00 in Shanghai'});
});

test('a later run shows the same line: the quote at night is not the brief\'s price', async () => {
  // At 18:32 on 29 December Yahoo quoted 6.6608, 0.17% from the interbank rate.
  const live = {time: epochAt('CN', '2026-12-29', '18:32'), price: 6.6608};
  assert.deepEqual(line(await yuanOn('2026-12-29', '18:40', upTo('2026-12-29'), live)), ['6.6722', '-0.15%']);
  assert.deepEqual(line(await yuanOn('2026-12-30', '08:00', upTo('2026-12-29'), live)), ['6.6722', '-0.15%'], 'before the next session closes');
});

test('on a mainland holiday the line stays on the last session, and after it the change spans the holiday', async () => {
  const prices = [['2026-12-30', 6.67], ['2026-12-31', 6.66], ['2027-01-01', 6.2], ['2027-01-04', 6.6267]];
  assert.deepEqual(line(await yuanOn('2027-01-01', '16:30', prices.slice(0, 3))), ['6.6600', '-0.15%'], 'New Year\'s Day has prices, and is no session');
  const after = await yuanOn('2027-01-04', '16:30', prices);
  assert.deepEqual(line(after), ['6.6267', '-0.50%']);
  assert.equal(after.data.indexSessions.usdCny.prevSession, '2026-12-31');
});

test('a price that is missing is never replaced by another day or hour', async () => {
  const without = day => upTo('2026-12-29').filter(([date]) => date !== day);
  const noBase = await yuanOn('2026-12-29', '16:30', without('2026-12-28'));
  assert.deepEqual(line(noBase), ['6.6722', 'N/A'], 'the level stands; only the change is withheld');
  assert.deepEqual(noBase.flag, {field: 'usdCnyChange', check: 'session', value: 'N/A', bound: 0, reason: 'the 2026-12-28 session is missing from the series'});
  const today = [[without('2026-12-29'), 'the price is from 2026-12-28, and the latest closed session is 2026-12-29'],
    [[...without('2026-12-29'), ['2026-12-29', null]], 'no current price']];
  for (const [prices, reason] of today) {
    const run = await yuanOn('2026-12-29', '16:30', prices);
    assert.deepEqual(line(run), ['N/A', 'N/A'], reason);
    assert.equal(run.flag.reason, reason);
    assert.ok(run.data._health.missing.includes('USD/CNY'), 'the brief names what is missing');
  }
});

test('the half hour that ends at 16:00 counts only once it has ended', async () => {
  assert.deepEqual(line(await yuanOn('2026-12-29', '15:59')), ['N/A', 'N/A']);
  assert.deepEqual(line(await yuanOn('2026-12-29', '16:00')), ['6.6722', '-0.15%']);
});

test('an answer that is no chart leaves the line out, and the brief names it as missing', async () => {
  for (const answer of ['<html>Too many requests</html>', {chart: {result: null, error: {code: 'Not Found'}}}, null]) {
    const {data} = await runFetchingNode('Fetch All China Market Data', () => answer, undefined, epochAt('CN', '2026-12-29', '16:30') * 1000);
    assert.deepEqual([data.usdCny, data.usdCnyChange], ['N/A', 'N/A']);
    assert.ok(data._health.missing.includes('USD/CNY'));
  }
});

test('the word follows the change the table prints, and a change that rounds to zero is steady', () => {
  const words = {'+0.01%': 'weaker', '-0.01%': 'stronger', '+0.00%': 'steady', '-0.00%': 'steady', '+1.20%': 'weaker', '-1.20%': 'stronger'};
  for (const [change, word] of Object.entries(words)) assert.equal(noteFor(change), 'Yuan ' + word + ' against the dollar', change);
  assert.equal(noteFor('N/A'), null, 'no change, no word');
});
