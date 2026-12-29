// ============================================
// FETCH ALL MARKET DATA - MarketPulse v6.0 (CN)
// China Market Edition
// Data Sources: Yahoo Finance, World Bank, China Securities Index Co., ChinaBond, NIFC, NBS, Google News
// ============================================


// ===== DATA-HEALTH INSTRUMENTATION (hardening) =====
// LOUD failures so N/A can never masquerade as success.
// Grep n8n logs:  [MarketPulse][FETCH-FAIL] / [MarketPulse][DATA-HEALTH]
const { health, fail } = createMarketHealth();

// Time budget (the US node's pattern): return what was fetched before n8n's 300 s limit, with
// health flags set, rather than nothing. Sources added in W32 are skipped when little time is left.
const NODE_START = Date.now();
const TIME_BUDGET_MS = 235000;
const RETRY_RESERVE_MS = 20000;
function msLeft() { return TIME_BUDGET_MS - (Date.now() - NODE_START); }
const safeFetch = retrySourceFetch(options => this.helpers.httpRequest(options), {
  msLeft, reserveMs: RETRY_RESERVE_MS, includeNetwork: true,
  logRetry: (attempt, options) => console.log('Retry ' + attempt + '/2 (' + Math.round(msLeft() / 1000) + 's budget left): ' + (options.url || '').substring(0, 60))
});
const isoDay = date => date.toISOString().slice(0, 10);

const results = {
  // China Market Indices
  csi300: 'N/A',
  csi300Change: 'N/A',
  sseComposite: 'N/A',
  sseCompositeChange: 'N/A',
  szseComponent: 'N/A',
  szseComponentChange: 'N/A',
  hangSeng: 'N/A',
  hangSengChange: 'N/A',
  // Commodities & Forex
  gold: 'N/A',
  goldChange: 'N/A',
  usdCny: 'N/A',
  usdCnyChange: 'N/A',
  usdCnyTime: 'N/A',
  // Economic Indicators (World Bank - China)
  gdpValue: 'N/A',
  gdpYear: 'N/A',
  cpiValue: 'N/A',
  cpiYear: 'N/A',
  unemploymentValue: 'N/A',
  unemploymentYear: 'N/A',
  // News Headlines
  headlines: 'No headlines available',
  csi300MarketTime: null,
  headlinesList: [],
  headlinesCount: 0,
  // Valuation, rates, trend and monthly prices (W32). Each value carries its own date.
  csi300PE: 'N/A', csi300PEDate: 'N/A', csi300Turnover: 'N/A', csi300VsMa200: 'N/A', maSignal: 'N/A',
  cgb10Y: 'N/A', cgb10YDate: 'N/A',
  lpr1Y: 'N/A', lpr5Y: 'N/A', lprDate: 'N/A',
  ppiValue: 'N/A', ppiMonth: 'N/A', pmiValue: 'N/A', pmiNonMfg: 'N/A', pmiMonth: 'N/A',
  cpiSource: 'World Bank'
};

// --- Helper Functions ---

// A change that two dated prices cannot prove reads N/A, with the reason on record (W38).
function withholdChange(field, dated) {
  health.suspect = health.suspect || [];
  health.suspect.push(MP_SESSIONS.flag(field, dated));
  console.error('🟠 [MarketPulse][SESSION] ' + field + ' unavailable: ' + dated.reason);
}

// --- 1. FETCH CHINA MARKET INDICES (Yahoo Finance) ---
// The four equity indices change only from two dated closes of consecutive sessions of their own
// exchange (market-sessions.js, W38/W39), computed in section 2a below. Yahoo's chartPreviousClose
// on a one-day chart was often two or three sessions old for Shanghai, Shenzhen and Hong Kong:
// 38 of 54 of their published changes from 2026-11-24 to 12-17 used an older base, 10 with the
// wrong sign. Gold is a US market and the yuan trades into the night: each has its own step below.
const indices = [
  { symbol: '000300.SS', namePrice: 'csi300', nameChange: 'csi300Change', label: 'CSI 300', exchange: 'CN', range: '1mo' },
  { symbol: '000001.SS', namePrice: 'sseComposite', nameChange: 'sseCompositeChange', label: 'SSE Composite', exchange: 'CN', range: '1mo' },
  { symbol: '399001.SZ', namePrice: 'szseComponent', nameChange: 'szseComponentChange', label: 'SZSE Component', exchange: 'CN', range: '1mo' },
  { symbol: '^HSI', namePrice: 'hangSeng', nameChange: 'hangSengChange', label: 'Hang Seng', exchange: 'HK', range: '1mo' }
];
const indexCharts = [];

for (const idx of indices) {
  try {
    // Through the same retrying request as every other China source and the US quotes (W38).
    const result = yahooChartResult(await safeFetch(yahooChartRequest(idx.symbol, idx.range)));
    if (result) {
      const meta = result.meta;
      const price = meta.regularMarketPrice;
      // The exchange timestamp distinguishes a new trading session from a rerun.
      if (idx.symbol === '000300.SS' && meta.regularMarketTime) results.csi300MarketTime = meta.regularMarketTime;
      if (price) results[idx.namePrice] = price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      indexCharts.push({ idx, result });
    }
    await fetchDelay(500);
  } catch (e) { fail(idx.label, e); }
}

// --- 2. CSI 300 VALUATION, TURNOVER AND TREND (China Securities Index Co.) ---
// One request for the last 320 days: the trailing P/E (published after the session, so the latest
// row with one carries its own date), turnover, and the closes for the 200-day average (W29).
// Its dated closes also give the CSI 300 its previous session (section 2a): Yahoo keeps no daily
// history for 000300.SS, only the latest bar.
let csiPerfAnswer = null;
try {
  if (msLeft() > RETRY_RESERVE_MS) {
    const end = new Date(), start = new Date(end.getTime() - 320 * 86400000);
    csiPerfAnswer = await safeFetch({ method: 'GET', timeout: 20000,
      url: 'https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=000300&startDate=' + isoDay(start).replaceAll('-', '') + '&endDate=' + isoDay(end).replaceAll('-', '') });
    const perf = parseCsiPerformance(csiPerfAnswer);
    if (perf && perf.pe !== null) { results.csi300PE = perf.pe.toFixed(2); results.csi300PEDate = perf.peDate; }
    if (perf && perf.turnoverBn !== null) results.csi300Turnover = perf.turnoverBn.toFixed(0);
    if (perf && perf.vsMa200 !== null) { results.csi300VsMa200 = (perf.vsMa200 >= 0 ? '+' : '') + perf.vsMa200.toFixed(1) + '%'; results.maSignal = perf.maSignal; }
    if (!perf) fail('CSI 300 valuation', new Error('no sessions in the response'));
  }
} catch (e) { fail('CSI 300 valuation', e); }

// --- 2a. DAILY INDEX CHANGES FROM DATED SESSIONS (W38/W39) ---
// Each change pairs the quote's own price, dated by the exchange's timestamp, with the close of the
// immediately preceding session of the same exchange: Shanghai and Shenzhen on the mainland
// calendar, the Hang Seng on Hong Kong's. Anything unproven reads N/A and is flagged, with the reason.
results.indexSessions = {};
// Gold: the latest closed US session's level and change, the same figures as the US edition's (W69).
try {
  await publishDatedCloses({ symbol: 'GC=F', future: { root: 'GC', venue: 'CMX' }, namePrice: 'gold', nameChange: 'goldChange',
    format: close => '$' + close.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
  { results, health, request: safeFetch, now: Date.now() });
} catch (e) { fail('Gold', e); }
// The yuan at 16:00 in Shanghai on the latest closed mainland session, and its change since 16:00 on the session
// before: Yahoo's half-hour prices, which carry their own times (W71). The change used Yahoo's undated previous
// close until then, and from 2026-12-01 to 12-29 the brief named the wrong direction on 5 of 21 days. On each of
// those days the 16:00 price stood within 0.02% of the interbank reference rate; Yahoo's quote at night strayed.
try {
  const halfHours = yahooChartRequest('CNY=X', '1mo');
  halfHours.url = halfHours.url.replace('interval=1d', 'interval=30m');
  const chart = yahooChartResult(await safeFetch(halfHours));
  const now = Date.now();
  const prices = yuanAtFour(chart, now);
  const latest = prices.at(-1);
  const dated = MP_SESSIONS.pair({ exchange: 'CN', price: latest?.close, marketTime: latest?.time, bars: prices, now });
  results.indexSessions.usdCny = MP_SESSIONS.evidence(dated, 'Yahoo Finance CNY=X half-hour prices, 16:00 in Shanghai');
  if (dated.session === MP_SESSIONS.latestSettledSession('CN', now)) {
    results.usdCny = latest.close.toFixed(4);
    results.usdCnyTime = yuanTimeLabel(dated.session);
  }
  if (dated.ok) results.usdCnyChange = dated.change;
  else withholdChange('usdCnyChange', dated);
} catch (e) { fail('USD/CNY', e); }
for (const { idx, result } of indexCharts) {
  const meta = result.meta;
  const fromCsi = idx.symbol === '000300.SS';
  const dated = MP_SESSIONS.pair({ exchange: idx.exchange, price: meta.regularMarketPrice, marketTime: meta.regularMarketTime,
    bars: fromCsi ? MP_SESSIONS.csiBars(csiPerfAnswer) : MP_SESSIONS.yahooBars(result, idx.exchange), now: Date.now() });
  results.indexSessions[idx.namePrice] = MP_SESSIONS.evidence(dated, fromCsi
    ? 'China Securities Index daily closes (previous session); Yahoo Finance 000300.SS (current price)'
    : 'Yahoo Finance ' + idx.symbol + ' daily bars');
  if (meta.regularMarketPrice && dated.ok) results[idx.nameChange] = dated.change;
  else if (meta.regularMarketPrice) withholdChange(idx.nameChange, dated);
}

// --- 2b. CHINA 10-YEAR GOVERNMENT BOND YIELD (ChinaBond, CCDC) ---
try {
  if (msLeft() > RETRY_RESERVE_MS) {
    const end = new Date(), start = new Date(end.getTime() - 14 * 86400000);
    const curve = parseChinaBondCurve(await safeFetch({ method: 'GET', timeout: 20000, json: false,
      url: 'https://yield.chinabond.com.cn/cbweb-pbc-web/pbc/historyQuery?startDate=' + isoDay(start) + '&endDate=' + isoDay(end) + '&gjqx=0&qxId=ycqx&locale=cn_ZH' }));
    if (curve) { results.cgb10Y = curve.y10.toFixed(2) + '%'; results.cgb10YDate = curve.date; }
    else fail('ChinaBond 10Y', new Error('curve row not found'));
  }
} catch (e) { fail('ChinaBond 10Y', e); }

// --- 2c. LOAN PRIME RATE (National Interbank Funding Center) ---
try {
  if (msLeft() > RETRY_RESERVE_MS) {
    const end = new Date(), start = new Date(end.getTime() - 90 * 86400000);
    const lpr = parseLpr(await safeFetch({ method: 'GET', timeout: 20000,
      url: 'https://www.chinamoney.com.cn/ags/ms/cm-u-bk-currency/LprHis?lang=CN&strStartDate=' + isoDay(start) + '&strEndDate=' + isoDay(end) + '&pageNum=1&pageSize=20' }));
    if (lpr) { results.lpr1Y = lpr.lpr1Y.toFixed(2) + '%'; results.lpr5Y = lpr.lpr5Y.toFixed(2) + '%'; results.lprDate = lpr.date; }
    else fail('NIFC LPR', new Error('no fixing in the response'));
  }
} catch (e) { fail('NIFC LPR', e); }

// --- 3. FETCH CHINA ECONOMIC DATA (World Bank API) ---

// GDP Growth
try {
  const gdpData = await this.helpers.httpRequest({
    method: 'GET',
    url: 'https://api.worldbank.org/v2/country/CN/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=5&mrv=1',
    timeout: 30000
  });

  if (gdpData && gdpData[1] && gdpData[1][0]) {
    const obs = gdpData[1][0];
    if (obs.value !== null) {
      const sign = obs.value >= 0 ? '+' : '';
      results.gdpValue = sign + parseFloat(obs.value).toFixed(2) + '%';
      results.gdpYear = obs.date;
    }
  }
} catch (e) { fail('World Bank GDP', e); }

// CPI Inflation
try {
  const cpiData = await this.helpers.httpRequest({
    method: 'GET',
    url: 'https://api.worldbank.org/v2/country/CN/indicator/FP.CPI.TOTL.ZG?format=json&per_page=5&mrv=1',
    timeout: 30000
  });

  if (cpiData && cpiData[1] && cpiData[1][0]) {
    const obs = cpiData[1][0];
    if (obs.value !== null) {
      results.cpiValue = parseFloat(obs.value).toFixed(2) + '%';
      results.cpiYear = obs.date;
    }
  }
} catch (e) { fail('World Bank CPI', e); }

// Unemployment Rate
try {
  const unempData = await this.helpers.httpRequest({
    method: 'GET',
    url: 'https://api.worldbank.org/v2/country/CN/indicator/SL.UEM.TOTL.ZS?format=json&per_page=5&mrv=1',
    timeout: 30000
  });

  if (unempData && unempData[1] && unempData[1][0]) {
    const obs = unempData[1][0];
    if (obs.value !== null) {
      results.unemploymentValue = parseFloat(obs.value).toFixed(2) + '%';
      results.unemploymentYear = obs.date;
    }
  }
} catch (e) { fail('World Bank Unemployment', e); }

// --- 3b. MONTHLY PRICES AND PMI (National Bureau of Statistics) ---
// The newest CPI, PPI and PMI release each give one figure (W30). The monthly CPI replaces the World Bank's
// annual figure when read; otherwise the annual figure stays, with its year as the label, and the brief says so.
// The listing holds 15 releases a page, and newer ones push these three on to the second (W62): the brief lost a
// figure this way on 7 of 27 days to 2026-12-29. So older pages are read, up to the fourth, until all three
// releases are found. Over the year to that day the second page was always enough.
const readNbs = href => safeFetch({ method: 'GET', url: resolveNbsLink(href), timeout: 20000, json: false });
const nbs = {};
try {
  for (const page of ['', 'index_1.html', 'index_2.html', 'index_3.html']) {
    if (msLeft() <= RETRY_RESERVE_MS) break;
    Object.assign(nbs, { ...parseNbsListing(await readNbs(page)), ...nbs });   // the newer page's release stands
    if (nbs.cpi && nbs.ppi && nbs.pmi) break;
  }
  if (!Object.keys(nbs).length) fail('NBS releases', new Error('no CPI, PPI or PMI release in the listing'));
} catch (e) { fail('NBS releases', e); }
// From November 2025 to April 2026 the PPI titles told the change in words ("同比降幅收窄"); the figure was on the
// release's own page, in its first sentence.
async function nbsFigure(kind) {
  const release = nbs[kind], label = 'NBS ' + kind.toUpperCase();
  if (!release || (release.yoy === null && msLeft() <= RETRY_RESERVE_MS)) return null;
  try {
    const stated = release.yoy ?? nbsYearOnYear(stripTags(await readNbs(release.href)).replace(/\s+/g, ''), '全国' + NBS_SUBJECTS[kind]);
    if (stated !== null && Math.abs(stated) <= 15) return { value: signedPct(stated, 1), month: monthLabel(release.year, release.month) };
    fail(label, new Error('no usable year-on-year figure in the release'));
  } catch (e) { fail(label, e); }
  return null;
}
const monthlyCpi = await nbsFigure('cpi'), monthlyPpi = await nbsFigure('ppi');
if (monthlyCpi) { results.cpiValue = monthlyCpi.value; results.cpiYear = monthlyCpi.month; results.cpiSource = 'NBS'; }
if (monthlyPpi) { results.ppiValue = monthlyPpi.value; results.ppiMonth = monthlyPpi.month; }
try {
  if (nbs.pmi && msLeft() > RETRY_RESERVE_MS) {
    const pmi = parseNbsPmi(await readNbs(nbs.pmi.href));
    if (pmi) {
      results.pmiValue = pmi.pmi.toFixed(1);
      results.pmiMonth = monthLabel(nbs.pmi.year, nbs.pmi.month);
      if (pmi.nonMfg !== null) results.pmiNonMfg = pmi.nonMfg.toFixed(1);
    } else fail('NBS PMI', new Error('PMI sentence not found'));
  }
} catch (e) { fail('NBS PMI', e); }

// --- 4. FETCH NEWS HEADLINES (Google News RSS search, same-day items) ---

try {
  // Google News search RSS ranks by relevance unless the query carries when:1d. Without it the same
  // May–August articles led the feed for a week in October 2026 and were cited as today's evidence.
  const rssResponse = await this.helpers.httpRequest({
    method: 'GET',
    url: 'https://news.google.com/rss/search?q=China+economy+OR+China+stocks+when:1d&hl=en&gl=US&ceid=US:en',
    timeout: 30000,
    json: false
  });

  populateMarketHeadlines(results, rssResponse, true);
} catch (e) { fail('RSS', e); }

// ===== HEALTH AUDIT: flag any critical field still N/A =====
const CRITICAL = {
  'CSI 300':'csi300',
  'SSE Composite':'sseComposite',
  'SZSE Component':'szseComponent',
  'Hang Seng':'hangSeng',
  'USD/CNY':'usdCny',
  'GDP':'gdpValue',
  'CPI':'cpiValue',
  'Unemployment':'unemploymentValue'
};
// Flag implausible changes without removing the available source values.
const CHANGE_BOUNDS = { csi300Change: 15, sseCompositeChange: 15, szseComponentChange: 15, hangSengChange: 15, goldChange: 10, usdCnyChange: 5 };
auditMarketHealth(results, health, CRITICAL, CHANGE_BOUNDS);
// A monthly figure that could not be read is named too, and so are the P/E and the bond yield, which the long-term
// reading rests on. They do not count towards an outage: the prices are what the brief cannot do without (W62).
const unread = [
  ['monthly CPI', results.cpiSource !== 'NBS' && results.cpiValue !== 'N/A'],
  ['PPI', results.ppiValue === 'N/A'],
  ['PMI', results.pmiValue === 'N/A'],
  ['CSI 300 P/E', results.csi300PE === 'N/A'],
  ['10Y government bond', results.cgb10Y === 'N/A'],
].filter(([, missing]) => missing).map(([label]) => label);
health.missing.push(...unread);
if (unread.length && health.status === 'OK') health.status = 'DEGRADED';
health.elapsedMs = Date.now() - NODE_START;
if (msLeft() <= 0) console.error('🟠 [MarketPulse][TIME-BUDGET] exhausted after ' + Math.round(health.elapsedMs / 1000) + 's - some sources were skipped to protect the run');

publishMarketHealth(results, health, CRITICAL);

return [{ json: results }];
