import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MP_SESSIONS, EXCHANGE_OF, closeTime, csiPerf, yahooChart} from './helpers/sessions.mjs';
import {runFetchingNode} from './helpers/fetch-node.mjs';

// W39 (2026-12-18): every daily index change MoatPillar published from 2026-11-20 (US) and 2026-11-23
// (China) to 2026-12-17, against the exchanges' own closes. The fixture holds the official closes and
// the published figures; tests/fixtures/w39/index-sessions.json names the sources. 40 of the 106
// comparisons of the W39 check were measured from an older session than the previous one, 11 of them
// with the wrong sign. Re-measured from dated sessions, each equals the official change.
const W39 = JSON.parse(readFileSync('tests/fixtures/w39/index-sessions.json', 'utf8'));
const FIELD = {'^GSPC': 'sp500', '^DJI': 'dowJones', '000300.SS': 'csi300', '000001.SS': 'sseComposite', '399001.SZ': 'szseComponent', '^HSI': 'hangSeng'};
// The scheduled run that published an edition: 16:30 in Kuala Lumpur for China, 21:00 for the US.
const runOf = edition => published => Date.parse(published + (edition === 'CN' ? 'T08:30:00Z' : 'T13:00:00Z'));
const closesBefore = (symbol, session) => Object.entries(W39.closes[symbol]).filter(([day]) => day < session);
const officialClose = (symbol, session) => W39.closes[symbol][session];
// The base the published figure implies: the undated close Yahoo's meta fields or a shifted series gave.
const impliedBase = c => c.printedLevel / (1 + c.printedPct / 100);

// The pair as the fixed fetch measures it: Yahoo's dated bars, the session's own bar empty (as Yahoo
// served Shanghai, Shenzhen and Hong Kong at 16:30), absent (as the S&P 500's on 2026-12-16) or final;
// for the CSI 300, China Securities Index's rows.
function remeasure(c, latest) {
  const exchange = EXCHANGE_OF[c.symbol], price = officialClose(c.symbol, c.session);
  const rows = [...closesBefore(c.symbol, c.session), ...(latest === 'absent' ? [] : [[c.session, latest === 'empty' ? null : price]])];
  const bars = c.symbol === '000300.SS' ? MP_SESSIONS.csiBars(csiPerf(rows.filter(([, close]) => close !== null)))
    : rows.map(([date, close]) => ({date, close}));
  return MP_SESSIONS.pair({exchange, price, marketTime: closeTime(exchange, c.session), bars, now: runOf(c.edition)(c.published)});
}
const sign = x => Math.sign(Math.round(x * 100));

test('W39 fixture: the comparisons and counts of the W39 check', () => {
  const checked = W39.comparisons.filter(c => c.inW39Check);
  assert.equal(W39.comparisons.length, 112, '106 in the check, plus the first session of each of the six indices');
  assert.equal(checked.length, 106);
  assert.equal(checked.filter(c => c.flagged).length, 40);
  assert.equal(checked.filter(c => c.reversed).length, 11);
  assert.equal(W39.comparisons.filter(c => !c.inW39Check && c.flagged).length, 0);
  const bySymbol = {};
  for (const c of checked) (bySymbol[c.symbol] ??= [0, 0])[c.flagged ? 0 : 1]++;
  assert.deepEqual(bySymbol, {'^GSPC': [1, 16], '^DJI': [1, 16], '000300.SS': [0, 18], '000001.SS': [12, 6], '399001.SZ': [13, 5], '^HSI': [13, 5]});
  for (const c of W39.comparisons) assert.ok(Math.abs(officialClose(c.symbol, c.session) - c.printedLevel) <= 0.0101, 'the published level was right: ' + c.symbol + ' ' + c.session);
});

test('W39 replay: each published change, re-measured from dated sessions, equals the official change', () => {
  for (const c of W39.comparisons) {
    const exchange = EXCHANGE_OF[c.symbol], label = c.edition + ' ' + c.published + ' ' + c.symbol;
    for (const latest of ['empty', 'absent', 'final']) {
      const r = remeasure(c, latest);
      assert.equal(r.reason, '', label + ' (' + latest + ')');
      assert.equal(r.prevSession, MP_SESSIONS.previousSession(exchange, c.session), label);
      assert.ok(Math.abs(r.pct - c.officialPct) <= 0.0051, label + ': ' + r.pct + ' vs ' + c.officialPct);
      assert.equal(sign(r.pct), sign(c.officialPct), label + ' direction');
    }
  }
});

test('W39 replay: the 40 exceptions change, 11 of them in sign, and the 72 controls stay as published', () => {
  let reversed = 0;
  for (const c of W39.comparisons) {
    const r = remeasure(c, 'empty'), label = c.edition + ' ' + c.published + ' ' + c.symbol;
    if (c.flagged) {
      assert.ok(Math.abs(r.pct - c.printedPct) > 0.015, label + ': the fix changes the published figure');
      // Each exception's published base was an older session than the previous one.
      const base = impliedBase(c), prev = officialClose(c.symbol, r.prevSession);
      assert.ok(Math.abs(base / prev - 1) > 1e-4, label + ': not the previous close');
      if (c.reversed) { reversed++; assert.notEqual(sign(r.pct), sign(c.printedPct), label + ' sign'); }
      else assert.equal(sign(r.pct), sign(c.printedPct), label + ' same sign, wrong size');
    } else {
      assert.ok(Math.abs(r.pct - c.printedPct) <= 0.015, label + ': ' + r.pct + ' vs published ' + c.printedPct);
    }
  }
  assert.equal(reversed, 11);
});

// The acceptance checks of W40, through the actual fetch nodes, with Yahoo's undated fields set to the
// base each published figure implies: the fix must not read them.
function editionResponse(edition, published, {csiToday = true} = {}) {
  const rows = W39.comparisons.filter(c => c.edition === edition && c.published === published);
  const bySymbol = Object.fromEntries(rows.map(c => [c.symbol, c]));
  return options => {
    const url = options.url;
    if (url.includes('csindex.com.cn')) {
      const c = bySymbol['000300.SS'];
      return csiPerf([...closesBefore(c.symbol, c.session), ...(csiToday ? [[c.session, officialClose(c.symbol, c.session)]] : [])]);
    }
    if (!url.includes('finance.yahoo.com')) throw new Error('offline in this test');
    const symbol = decodeURIComponent(url.split('/chart/')[1].split('?')[0]), c = bySymbol[symbol];
    if (!c) throw new Error('not part of this replay');
    const exchange = EXCHANGE_OF[symbol], price = officialClose(symbol, c.session), stale = impliedBase(c);
    // Yahoo keeps one bar for the CSI 300; the S&P 500's latest bar was absent on 2026-12-16; the others were empty at 16:30.
    const bars = symbol === '000300.SS' ? [[c.session, price]]
      : [...closesBefore(symbol, c.session), ...(symbol === '^GSPC' ? [] : [[c.session, null]])];
    return yahooChart({exchange, bars, price, marketTime: closeTime(exchange, c.session), meta: {chartPreviousClose: stale, previousClose: stale}});
  };
}
async function replayEdition(edition, published, options) {
  const name = edition === 'CN' ? 'Fetch All China Market Data' : 'Fetch All Market Data';
  const {data} = await runFetchingNode(name, editionResponse(edition, published, options), undefined, runOf(edition)(published));
  for (const c of W39.comparisons.filter(x => x.edition === edition && x.published === published)) {
    const evidence = data.indexSessions[FIELD[c.symbol]];
    assert.deepEqual([evidence.status, evidence.session, evidence.prevSession], ['ok', c.session, MP_SESSIONS.previousSession(EXCHANGE_OF[c.symbol], c.session)], c.symbol);
    assert.equal(evidence.prevClose, officialClose(c.symbol, evidence.prevSession), c.symbol + ' measured from the official previous close');
  }
  assert.ok(!(data._health.suspect || []).some(item => item.check === 'session'));
  return data;
}

test('W40 acceptance, US: Dec 15 S&P 500 -1.30% and Dec 16 Dow +0.43%', async () => {
  const dec16 = await replayEdition('US', '2026-12-16');
  assert.equal(dec16.sp500Change, '-1.30%', 'published as -2.44%, from the Friday close');
  const dec17 = await replayEdition('US', '2026-12-17');
  assert.equal(dec17.dowJonesChange, '+0.43%', 'published from the Monday close');
});

test('W40 acceptance, China: Dec 9 all down with the CSI 300 at -0.45%, and Dec 17 Hang Seng -0.38%', async () => {
  const dec9 = await replayEdition('CN', '2026-12-09');
  assert.equal(dec9.csi300Change, '-0.45%');
  for (const field of ['sseCompositeChange', 'szseComponentChange', 'hangSengChange']) assert.match(dec9[field], /^-\d+\.\d\d%$/, field);
  // China Securities Index may not have the day's own row by 16:30; the previous session's is what counts.
  const dec17 = await replayEdition('CN', '2026-12-17', {csiToday: false});
  assert.equal(dec17.hangSengChange, '-0.38%');
});
