import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runFetchingNode, FETCH_NOW } from './helpers/fetch-node.mjs';
import { EXCHANGE_OF, closeTime, csiPerf, lastClosedSession, sessionsTo, yahooChart } from './helpers/sessions.mjs';

// Run the actual Code-node bodies with local responses and immediate timers.
// There is no network function in the sandbox, and each test expects one request.
async function fetchStock(edition, meta) {
  const name = edition === 'US' ? 'Fetch Stock Prices' : 'Fetch CN Stock Prices';
  const { data, requested } = await runFetchingNode(name, () => ({ chart: { result: [{ meta: { regularMarketPrice: 100, currency: 'CNY', ...meta } }] } }));
  assert.equal(requested.length, 1);
  assert.match(requested[0].url, /\/ACME\?/);
  assert.equal(data.stockDetails.length, 1);
  return data;
}

test('US stock retries qualifying network errors and preserves backoff and request options', async () => {
  const { data, requested, delays } = await runFetchingNode('Fetch Stock Prices', (_, attempt) => {
    if (attempt < 3) throw new Error('ENETUNREACH');
    return { chart: { result: [{ meta: { regularMarketPrice: 105, chartPreviousClose: 100 } }] } };
  });
  assert.equal(requested.length, 3);
  assert.deepEqual(requested[1], requested[0]);
  assert.equal(requested[0].method, 'GET');
  assert.equal(requested[0].timeout, 15000);
  assert.deepEqual(delays, [2000, 4000, 500]);
  assert.equal(data.stockDetails[0].change, '+5.00%');
});

for (const [name, error] of [['Fetch Stock Prices', 'HTTP 403'], ['Fetch CN Stock Prices', 'ENETUNREACH']]) {
  test(`${name}: terminal failure stays explicit without adding retries`, async () => {
    const { data, requested } = await runFetchingNode(name, () => { throw new Error(error); });
    assert.equal(requested.length, 1);
    assert.equal(data.stockDetails[0].price, 'N/A');
    assert.equal(data.stockDetails[0].change, 'N/A');
  });
}

const sourceRss = '<rss><title>Feed</title><item><title><![CDATA[Market earnings &amp; outlook - Example News]]></title><link><![CDATA[https://example.com/earnings]]></link></item><item><title>Another market report title</title><link>javascript:invalid</link></item></rss>';
// China's official sources (W32), served from the fixtures read on 2026-10-14. Order matters: a release page before the listing.
const CN_FIXTURES = [
  ['csindex.com.cn', () => JSON.parse(readFileSync('tests/fixtures/cn/csi-perf-october.json', 'utf8'))],
  ['chinabond.com.cn', () => readFileSync('tests/fixtures/cn/chinabond-history.html', 'utf8')],
  ['chinamoney.com.cn', () => JSON.parse(readFileSync('tests/fixtures/cn/nifc-lpr.json', 'utf8'))],
  ['stats.gov.cn/sj/zxfb/2026', () => readFileSync('tests/fixtures/cn/nbs-pmi.html', 'utf8')],
  ['stats.gov.cn/sj/zxfb/', () => readFileSync('tests/fixtures/cn/nbs-listing.html', 'utf8')],
];
// Yahoo as a scheduled run finds it (W38): an exchange index has daily bars, its previous session
// closing at 100, and a quote of 105 stamped at the close of the last settled session; its undated
// meta fields hold other values, which the dated rule ignores. Yahoo keeps one bar for the CSI 300,
// whose quote matches the official close where the CSI fixture has that session. The five lines of W69
// have daily bars too, on the US sessions; gold's October contract closed at 90 before, a 16.67% move
// that the plausibility check flags. The yuan keeps the one-day shape and October's rule.
const CSI_FIXTURE_CLOSE = Object.fromEntries(JSON.parse(readFileSync('tests/fixtures/cn/csi-perf-october.json', 'utf8')).data
  .map(row => [String(row.tradeDate).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), row.close]));
const symbolOf = url => decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
const CONTRACT_NAME = { 'GC=F': 'Gold Oct 26', 'CL=F': 'Crude Oil Oct 26' };
function datedQuote(symbol, now, undated = {}) {
  const session = lastClosedSession('US', now), previous = sessionsTo('US', session, 2)[0];
  return yahooChart({ exchange: 'US', bars: [[previous, symbol.startsWith('GC') ? 90 : 100], [session, 105]], price: 111, marketTime: now / 1000,
    meta: { ...undated, shortName: CONTRACT_NAME[symbol] } });
}
function yahooResponse(url, now) {
  const symbol = symbolOf(url), exchange = EXCHANGE_OF[symbol];
  const undated = { chartPreviousClose: 80, previousClose: 90 };
  if (!exchange && symbol !== 'CNY=X') return datedQuote(symbol, now, undated);
  if (!exchange) return { chart: { result: [{ meta: { regularMarketPrice: 105, regularMarketTime: now / 1000, ...undated }, indicators: { quote: [{ close: [105] }] } }] } };
  const session = lastClosedSession(exchange, now);
  const days = sessionsTo(exchange, session, { '^GSPC': 201, '000300.SS': 1 }[symbol] || 21);
  const price = symbol === '000300.SS' ? CSI_FIXTURE_CLOSE[session] || 105 : 105;
  return yahooChart({ exchange, bars: days.map((day, i) => [day, i === days.length - 1 ? price : 100]), price, marketTime: closeTime(exchange, session), meta: undated });
}
function marketResponse({ url }, rss = sourceRss, now = FETCH_NOW) {
  for (const [host, load] of CN_FIXTURES) if (url.includes(host)) return load();
  if (url.includes('finance.yahoo.com')) return yahooResponse(url, now);
  if (url.includes('cnn.io')) return { fear_and_greed: { score: 64, rating: 'greed', previous_close: 60, previous_1_week: 55 } };
  if (url.includes('multpl.com')) return 'Current Shiller PE Ratio 25.5';
  if (url.includes('stlouisfed.org')) return { observations: Array.from({ length: 13 }, (_, index) => ({ value: String(index === 0 ? 110 : 100), date: new Date(Date.UTC(2026, 6 - index, 1)).toISOString().slice(0, 10) })) };
  if (url.includes('worldbank.org')) return [{}, [{ value: 4.5, date: '2025' }]];
  return rss;
}

// US: seven Yahoo quotes and the two contracts behind gold and oil. CN: six Yahoo quotes and gold's contract, CSI, ChinaBond, NIFC, three World Bank series, the NBS listing and the RSS feed; the
// PMI page is requested only when the listing links one (W32). The China run is clocked after the close of
// the CSI fixture's last session (2026-10-13), whose official closes date the CSI 300's change.
const OCT13_RUN = Date.parse('2026-10-13T09:00:00Z');
for (const [edition, name, expectedRequests] of [['US', 'Fetch All Market Data', 20], ['CN', 'Fetch All China Market Data', 16]]) {
  test(`${edition}: shared market helpers retain source requests, RSS evidence, and health signals`, async () => {
    const now = edition === 'CN' ? OCT13_RUN : FETCH_NOW;
    const { data, requested } = await runFetchingNode(name, options => marketResponse(options, sourceRss, now), undefined, now);
    assert.equal(requested.length, expectedRequests);
    assert.equal(data._health.status, 'OK');
    assert.deepEqual(data._health.failed, []);
    assert.deepEqual(data._health.missing, []);
    assert.equal(data.headlinesCount, 2);
    assert.deepEqual(data.headlinesLinks, ['https://example.com/earnings', null]);
    assert.equal(data.headlinesList[0], edition === 'CN' ? 'Market earnings & outlook' : 'Market earnings & outlook - Example News');
    assert.ok(data._health.suspect.some(item => item.field === 'goldChange'));
    assert.ok(!data._health.suspect.some(item => item.check === 'session'), 'every index change is dated');
    if (edition === 'US') {
      // 15:00 in New York on Thursday Sep 10: the last settled session is Wednesday's, measured from Tuesday's close.
      assert.equal(data.sp500Change, '+5.00%');
      assert.equal(data.dowJonesChange, '+5.00%');
      assert.equal(data.sp500MarketTime, closeTime('US', '2026-09-09'));
      assert.deepEqual(data.indexSessions.sp500, { session: '2026-09-09', close: 105, prevSession: '2026-09-08', prevClose: 100,
        status: 'ok', reason: '', source: 'Yahoo Finance ^GSPC daily bars' });
      // W69: the dated closes, neither the live quote (111) nor the undated prior closes (80 and 90).
      assert.deepEqual([data.vix, data.vixChange, data.gold, data.goldChange, data.oil, data.oilChange, data.dxy, data.dxyChange, data.btc, data.btcChange],
        ['105.00', '+5.00%', '$105.00', '+16.67%', '$105.00', '+5.00%', '105.00', '+5.00%', '$105', '+5.00%']);
      assert.deepEqual(requested.map(request => request.url).filter(url => /\.(CMX|NYM)\?/.test(url)).map(symbolOf), ['GCV26.CMX', 'CLV26.NYM']);
      assert.ok(requested.some(request => request.url.includes('%5EGSPC?interval=1d&range=1y')));
      assert.match(data.gdpValue, /QoQ annualized/);
      assert.deepEqual([data.cpiValue, data.cpiYear], ['10.00%', 'Jul 2026']);
    } else {
      // Tuesday Oct 13: each index measured from Monday's close; the CSI 300 from China Securities Index's.
      assert.equal(data.csi300, '4,275.68');
      assert.equal(data.csi300Change, '-0.29%');
      assert.deepEqual([data.sseCompositeChange, data.szseComponentChange, data.hangSengChange], ['+5.00%', '+5.00%', '+5.00%']);
      assert.deepEqual(data.indexSessions.csi300, { session: '2026-10-13', close: 4275.68, prevSession: '2026-10-12', prevClose: 4287.98, status: 'ok', reason: '',
        source: 'China Securities Index daily closes (previous session); Yahoo Finance 000300.SS (current price)' });
      assert.equal(data.indexSessions.hangSeng.source, 'Yahoo Finance ^HSI daily bars');
      assert.equal(data.gold, '$105.00');
      assert.equal(data.usdCny, '105.0000');
      assert.equal(data.csi300MarketTime, closeTime('CN', '2026-10-13'));
      // W32: the valuation, the bond yield, the policy rates and the monthly prices, each with its own date.
      assert.equal(data.csi300PE, '13.10'); assert.equal(data.csi300PEDate, '2026-10-13');
      assert.equal(data.csi300Turnover, '442'); assert.equal(data.csi300VsMa200, 'N/A');
      assert.equal(data.cgb10Y, '1.65%'); assert.equal(data.cgb10YDate, '2026-10-14');
      assert.deepEqual([data.lpr1Y, data.lpr5Y, data.lprDate], ['3.00%', '3.50%', '2026-09-20']);
      assert.deepEqual([data.cpiValue, data.cpiYear, data.cpiSource], ['+0.9%', 'Sep 2026', 'NBS']);
      assert.deepEqual([data.ppiValue, data.ppiMonth], ['+5.0%', 'Sep 2026']);
      assert.deepEqual([data.pmiValue, data.pmiNonMfg, data.pmiMonth], ['50.1', '50.2', 'Sep 2026']);
      assert.equal(data.gdpYear, '2025');
    }
  });
  test(`${edition}: source failures retain outage, failure codes, and missing fields`, async () => {
    const { data, requested } = await runFetchingNode(name, () => { throw Object.assign(new Error('HTTP 503'), { code: 'UPSTREAM' }); });
    // Each edition skips the requests that depend on a failed one: the US 200-day history and both contracts, the China PMI page and gold's contract.
    assert.equal(requested.length, expectedRequests - (edition === 'US' ? 3 : 2));
    assert.equal(data._health.status, 'OUTAGE');
    assert.ok(data._health.missing.length >= 8);
    assert.ok(data._health.failed.every(failure => failure.code === 'UPSTREAM'));
    assert.equal(data.headlinesCount, 0);
  });
  test(`${edition}: title-only RSS fallback retains evidence with unavailable links`, async () => {
    const { data } = await runFetchingNode(name, options => marketResponse(options, '<rss><title>Feed</title><title>Long market update title</title></rss>'));
    assert.deepEqual(data.headlinesList, ['Long market update title']);
    assert.deepEqual(data.headlinesLinks, [null]);
  });
}

// W34: multpl.com refused every connection from 2026-11-24. The US fetch then divides today's S&P 500
// by Shiller's E10 from the dashboard's data folder, and names Shiller as the source.
const refused = () => { throw Object.assign(new Error('connect ECONNREFUSED 167.99.28.11:443'), { code: 'ECONNREFUSED' }); };
const withE10 = e10Doc => options => {
  if (options.url.includes('multpl.com')) return refused();
  if (options.url.endsWith('/data/shiller-e10.json')) return e10Doc;
  return marketResponse(options);
};
test('US: when multpl.com fails, CAPE is today\'s S&P 500 over Shiller\'s E10, and the source says so', async () => {
  // The fixture clock is 2026-09-10 and the fixture S&P 500 is 105.
  const { data, requested } = await runFetchingNode('Fetch All Market Data', withE10({ month: '2026-08', e10: 4.2 }));
  assert.deepEqual([data.shillerPE, data.shillerStatus, data.shillerSource, data.shillerE10Month],
    ['25.0', 'Slightly Overvalued', 'Robert Shiller (shillerdata.com)', '2026-08']);
  assert.equal(data._health.status, 'OK');
  assert.deepEqual(data._health.missing, []);
  assert.ok(data._health.failed.some(f => f.source === 'CAPE' && f.code === 'ECONNREFUSED'), 'the failed source stays on record');
  assert.equal(requested.filter(r => r.url.endsWith('/data/shiller-e10.json')).length, 1);
});
test('US: a stale Shiller file leaves CAPE missing rather than old', async () => {
  const { data } = await runFetchingNode('Fetch All Market Data', withE10({ month: '2026-04', e10: 4.2 }));
  assert.equal(data.shillerPE, 'N/A');
  assert.equal(data.shillerSource, 'multpl.com');
  assert.ok(data._health.missing.includes('CAPE/Shiller'));
  assert.ok(data._health.failed.some(f => f.source === 'CAPE backup'));
});
test('US: the backup is not requested while multpl.com answers', async () => {
  const { data, requested } = await runFetchingNode('Fetch All Market Data', options => marketResponse(options));
  assert.equal(data.shillerSource, 'multpl.com');
  assert.ok(!requested.some(r => r.url.includes('shiller-e10')));
});

// W38: the China indices change only against the dated close of the previous session. On 2026-10-09 Yahoo
// gave SSE and SZSE a prior close of 0.0002050505 and the China post printed +1859927722.66%; October's
// half-to-double guard (W27) now applies to that dated close, and Yahoo's undated prior-close fields are
// not read for the indices. The yuan keeps October's rule on the undated fields.
// The run is the fixture clock, 03:00 on Friday Sep 11 in Shanghai: the last settled session is Sep 10.
function chinaResponse({ previous = {}, meta = {}, drop = [] } = {}) {
  return options => {
    const session = '2026-09-10', before = '2026-09-09', older = '2026-09-08';
    if (options.url.includes('csindex.com.cn')) return csiPerf([[older, 100], [before, previous['000300.SS'] ?? 100], [session, 105]]);
    if (!options.url.includes('finance.yahoo.com')) return marketResponse(options);
    const symbol = symbolOf(options.url), exchange = EXCHANGE_OF[symbol];
    if (/^GC/.test(symbol)) return yahooChart({ exchange: 'US', bars: [[older, 100], [before, 105]], price: 111, marketTime: FETCH_NOW / 1000, meta: { shortName: CONTRACT_NAME[symbol] } });
    if (!exchange) return { chart: { result: [{ meta: { regularMarketPrice: 105, chartPreviousClose: 100, regularMarketTime: FETCH_NOW / 1000, ...meta[symbol] },
      indicators: { quote: [{ close: [105] }] } }] } };
    const bars = symbol === '000300.SS' ? [[session, 105]]
      : [[older, 100], [before, previous[symbol] ?? 100], [session, null]].filter(([day]) => !drop.includes(symbol + ' ' + day));
    return yahooChart({ exchange, bars, price: 105, marketTime: closeTime(exchange, session), meta: { chartPreviousClose: 100, ...meta[symbol] } });
  };
}
const fetchChina = options => runFetchingNode('Fetch All China Market Data', chinaResponse(options));
const sessionFlag = (data, field) => (data._health.suspect || []).find(item => item.field === field && item.check === 'session');

test('CN: each index is measured from its exchange\'s previous session, with Yahoo\'s latest bar still empty', async () => {
  const { data } = await fetchChina();
  assert.deepEqual([data.csi300Change, data.sseCompositeChange, data.szseComponentChange, data.hangSengChange], ['+5.00%', '+5.00%', '+5.00%', '+5.00%']);
  assert.deepEqual(Object.values(data.indexSessions).map(s => [s.session, s.prevSession, s.status]),
    [['2026-09-09', '2026-09-08', 'ok'], ...Array(4).fill(['2026-09-10', '2026-09-09', 'ok'])], 'gold on the US session, the indices on their own');
  assert.equal(data._health.status, 'OK');
  assert.deepEqual(data._health.suspect || [], []);
});

test('CN: a broken previous close reads N/A and says why, instead of an impossible change', async () => {
  const broken = 0.0002050505;
  const { data, logs } = await fetchChina({ previous: { '000001.SS': broken, '399001.SZ': broken } });
  assert.equal(data.sseComposite, '105.00');
  assert.equal(data.sseCompositeChange, 'N/A');
  assert.equal(data.szseComponentChange, 'N/A');
  assert.equal(data.csi300Change, '+5.00%');
  assert.equal(data.hangSengChange, '+5.00%');
  assert.equal(data._health.status, 'OK', 'the levels are there; only the two changes are not');
  assert.deepEqual(sessionFlag(data, 'sseCompositeChange'), { field: 'sseCompositeChange', check: 'session', value: 'N/A', bound: 0, reason: 'the 2026-09-09 close is implausible' });
  assert.ok(sessionFlag(data, 'szseComponentChange'));
  assert.equal(data.indexSessions.sseComposite.status, 'unavailable');
  assert.ok(logs.some(line => line.includes('[MarketPulse][SESSION] sseCompositeChange unavailable')));
});

test('CN: Yahoo\'s undated prior close is never used for an index, even when the dated one is missing', async () => {
  // The fields that published two- and three-session moves in Nov and Dec 2026.
  const stale = { chartPreviousClose: 84, previousClose: 84 };
  const { data } = await fetchChina({ meta: { '000001.SS': stale, '^HSI': stale }, drop: ['^HSI 2026-09-09'] });
  assert.equal(data.sseCompositeChange, '+5.00%', 'measured from the dated Sep 9 close, not +25.00%');
  assert.equal(data.hangSengChange, 'N/A', 'no dated Sep 9 close, so no change');
  assert.equal(sessionFlag(data, 'hangSengChange').reason, 'the 2026-09-09 session is missing from the series');
});

test('CN: a large but possible move is still published and flagged, not withheld', async () => {
  const { data } = await fetchChina({ previous: { '000001.SS': 84 } });
  assert.equal(data.sseCompositeChange, '+25.00%');
  assert.ok(data._health.suspect.some(item => item.field === 'sseCompositeChange' && item.bound === 15));
});

test('CN: a previous close counts only strictly between half and double today\'s price', async () => {
  for (const [prior, expected] of [[52.5, 'N/A'], [52.6, '+99.62%'], [209.9, '-49.98%'], [210, 'N/A']]) {
    const { data } = await fetchChina({ previous: { '000001.SS': prior } });
    assert.equal(data.sseCompositeChange, expected, String(prior));
  }
});

test('CN: the CSI 300 change waits for China Securities Index\'s dated close and reads N/A without it', async () => {
  const failing = options => options.url.includes('csindex.com.cn') ? (() => { throw new Error('HTTP 503'); })() : chinaResponse()(options);
  const { data } = await runFetchingNode('Fetch All China Market Data', failing);
  assert.equal(data.csi300, '105.00');
  assert.equal(data.csi300Change, 'N/A');
  assert.equal(sessionFlag(data, 'csi300Change').reason, 'no earlier session in the series');
  assert.equal(data.sseCompositeChange, '+5.00%', 'the other indices do not depend on it');
});

test('CN: the yuan keeps October\'s guard on the undated prior close', async () => {
  const { data } = await fetchChina({ meta: { 'CNY=X': { chartPreviousClose: 0.0002050505, previousClose: 100 } } });
  assert.equal(data.usdCnyChange, '+5.00%', 'a usable alternate prior close replaces a broken chart close');
});

for (const edition of ['US', 'CN']) {
  for (const prior of [undefined, null, 0, -1, NaN, Infinity, '100', {}, []]) {
    test(`${edition}: unavailable prior close ${String(prior)} never becomes a flat return`, async () => {
      const data = await fetchStock(edition, { chartPreviousClose: prior });
      assert.equal(data.stockDetails[0].change, 'N/A');
      assert.match(data.watchlistSummary, /\(N\/A\)/);
      assert.doesNotMatch(data.watchlistSummary, /\+0\.00%/);
      if (edition === 'CN') assert.equal(data.stockDetails[0].arrow, '');
    });
  }
  test(`${edition}: unchanged prices retain a valid zero return`, async () => {
    const data = await fetchStock(edition, { chartPreviousClose: 100 });
    assert.equal(data.stockDetails[0].change, '+0.00%');
  });
  test(`${edition}: finite positive prior close preserves directional changes`, async () => {
    for (const [price, expected] of [[105, '+5.00%'], [95, '-5.00%']]) {
      const data = await fetchStock(edition, { regularMarketPrice: price, chartPreviousClose: 100 });
      assert.equal(data.stockDetails[0].change, expected);
    }
  });
  test(`${edition}: valid alternate prior close recovers absent or malformed chart close`, async () => {
    for (const prior of [undefined, null, 0, -1, NaN, Infinity, 'invalid']) {
      const data = await fetchStock(edition, { regularMarketPrice: 105, chartPreviousClose: prior, previousClose: 100 });
      assert.equal(data.stockDetails[0].change, '+5.00%');
    }
  });
  test(`${edition}: chart close remains preferred when both numeric closes are usable`, async () => {
    const data = await fetchStock(edition, { regularMarketPrice: 105, chartPreviousClose: 100, previousClose: 50 });
    assert.equal(data.stockDetails[0].change, '+5.00%');
  });
  test(`${edition}: overflowed return is unavailable`, async () => {
    const data = await fetchStock(edition, { chartPreviousClose: Number.MIN_VALUE });
    assert.equal(data.stockDetails[0].change, 'N/A');
    if (edition === 'CN') assert.equal(data.stockDetails[0].arrow, '');
  });
}

// 2026-10-14: Google News search RSS ranks by relevance unless the query carries when:1d. Without it the
// China edition published the same May–August articles for a week and cited them as today's evidence.
test('CN: the headline feed asks Google News for same-day items only', async () => {
  const { requested, data } = await runFetchingNode('Fetch All China Market Data', options => marketResponse(options));
  const rss = requested.filter(request => request.url.includes('news.google.com/rss/search'));
  assert.equal(rss.length, 1);
  assert.match(rss[0].url, /[?&]q=[^&]*when:1d/);
  assert.match(rss[0].url, /&hl=en&gl=US&ceid=US:en$/);
  assert.equal(data.headlinesCount, 2);
});

// W32: a year of CSI sessions gives the 200-day trend; a short series does not, and nothing is invented.
test('CN: the CSI 300 trend needs two hundred sessions and reads from the official closes', async () => {
  const series = n => ({ data: Array.from({ length: n }, (_, i) => ({ tradeDate: String(20260101 + i), close: 4000 + i, tradingVol: 1e9 + i, tradingValue: 4000, peg: 13 })) });
  const long = await runFetchingNode('Fetch All China Market Data', options => options.url.includes('csindex.com.cn') ? series(210) : marketResponse(options));
  assert.equal(long.data.maSignal, 'Golden Cross');
  assert.match(long.data.csi300VsMa200, /^\+\d+\.\d%$/);
  assert.equal(long.data.csi300PE, '13.00');
  const short = await runFetchingNode('Fetch All China Market Data', options => options.url.includes('csindex.com.cn') ? series(120) : marketResponse(options));
  assert.equal(short.data.csi300VsMa200, 'N/A'); assert.equal(short.data.maSignal, 'N/A');
  // The World Bank annual CPI stays when the NBS listing carries no release.
  const noNbs = await runFetchingNode('Fetch All China Market Data', options => options.url.includes('stats.gov.cn') ? '<html></html>' : marketResponse(options));
  assert.deepEqual([noNbs.data.cpiYear, noNbs.data.cpiSource, noNbs.data.ppiValue], ['2025', 'World Bank', 'N/A']);
  assert.ok(noNbs.data._health.failed.some(f => f.source === 'NBS releases'));
});
