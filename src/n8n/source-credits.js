// Who this brief may credit, and whether its headlines arrived (W76). On 2026-12-28 Google News refused the
// China edition's request: the brief had no headlines, did not say so, and still listed Google News as a source.
// A source is credited only when something in the brief came from it.
// It also decides which readings a brief may print at all (W80, W83).
const MP_SOURCES = (function () {
  const NEWS = {US: 'MarketWatch', CN: 'Google News'};
  // name: on the dashboard. short: in the post, where it differs. readings: the values it supplies.
  const ROWS = {
    US: data => [
      {name: 'CNN Fear & Greed', readings: ['fearGreedValue']},
      {name: 'FRED', readings: ['gdpValue', 'cpiValue', 'unemploymentValue', 'fedRateValue', 'treasury10Y', 'treasury2Y', 'buffettIndicator']},
      {name: NEWS.US, news: true},
      {name: 'Yahoo Finance', readings: ['sp500', 'dowJones', 'vix', 'gold', 'oil', 'dxy', 'btc', 'buffettIndicator'], watchlist: true},
      // The CAPE source is the one this run used: multpl.com, or Shiller's own E10 as the backup (W34).
      {name: data.shillerSource || 'multpl.com', readings: ['shillerPE']},
    ],
    CN: data => {
      // The monthly CPI is the NBS's; the World Bank's annual figure stands in when the NBS did not answer (W32).
      const monthlyCpi = data.cpiSource === 'NBS';
      return [
        {name: 'Yahoo Finance', readings: ['csi300', 'sseComposite', 'szseComponent', 'hangSeng', 'gold'], watchlist: true},
        {name: 'European Central Bank', readings: ['usdCny']},
        // The CSI 300's change is measured from this company's own previous close (W38).
        {name: 'China Securities Index Co.', short: 'CSI', readings: ['csi300PE', 'csi300Turnover', 'csi300VsMa200', 'csi300Change']},
        {name: 'ChinaBond', readings: ['cgb10Y']},
        // The bureau welcomes free reuse and asks for a visible credit that names its website (read 2026-12-29).
        {name: 'National Bureau of Statistics of China (www.stats.gov.cn)', short: 'NBS (www.stats.gov.cn)',
          readings: ['ppiValue', 'pmiValue', ...(monthlyCpi ? ['cpiValue'] : [])]},
        {name: 'World Bank', readings: ['gdpValue', 'unemploymentValue', ...(monthlyCpi ? [] : ['cpiValue'])]},
        {name: NEWS.CN, news: true},
      ];
    },
  };

  // The loan prime rate's publisher allows no reuse without written consent. No run asks for it any more, and one that
  // still carries it, such as a stored run, does not print it.
  const WITHDRAWN = {US: [], CN: ['lpr1Y', 'lpr5Y', 'lprDate']};
  // A bond yield is a statement about one day. Without that day it is left out, and so is what is built on it.
  const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  const withoutYield = reading => ({...reading, stocksVsBonds: null, rates: null,
    changes: Array.isArray(reading.changes) ? reading.changes.filter(change => change?.kind !== 'bonds') : []});
  // The yuan's days name the European Central Bank. A rate without them is an old run's, which Yahoo supplied.
  const fromBank = days => typeof days === 'string' && days.includes('European Central Bank');

  // The run's items as a brief may use them. The post and the dashboard both start from here, before anything else
  // reads the data, so a commentary that cites a withdrawn reading fails its citation check.
  function printable(items, edition) {
    const data = Object.assign({}, ...items.map(item => item.json)), china = edition === 'CN';
    const undated = china && !isDay(data.cgb10YDate), foreign = china && !fromBank(data.usdCnyTime);
    const left = new Set([...WITHDRAWN[edition], ...(undated ? ['cgb10Y', 'cgb10YDate'] : []), ...(foreign ? ['usdCny', 'usdCnyChange', 'usdCnyTime'] : [])]);
    return items.map(item => {
      const json = Object.fromEntries(Object.entries(item.json || {}).filter(([key]) => !left.has(key)));
      if (undated && MP_POLICY.record(json.longTermReading)) json.longTermReading = withoutYield(json.longTermReading);
      return {...item, json};
    });
  }

  const hasHeadlines = data => Array.isArray(data.headlinesList) && data.headlinesList.some(MP_POLICY.isUsableHeadline);
  const hasWatchlist = data => Array.isArray(data.stockDetails) && data.stockDetails.some(stock => MP_POLICY.isUsableFact(stock?.change));
  const supplied = (row, data) => {
    if (row.news) return hasHeadlines(data);
    return row.readings.some(key => MP_POLICY.isUsableFact(data[key], key)) || (!!row.watchlist && hasWatchlist(data));
  };
  const credited = (data, edition) => ROWS[edition](data).filter(row => supplied(row, data))
    .map(row => ({name: row.name, short: row.short || row.name}));

  // delivered: headlines arrived. empty: the feed answered and listed nothing. filtered: it listed entries, none
  // usable. failed: refused, timed out, or the answer was not a feed. unknown: the run kept no record of it.
  function newsCoverage(data, edition) {
    const outcome = status => ({source: NEWS[edition], status});
    if (hasHeadlines(data)) return outcome('delivered');
    const failures = Array.isArray(data._health?.failed) ? data._health.failed : [];
    if (failures.some(failure => failure?.source === 'RSS')) return outcome('failed');
    return outcome(['empty', 'filtered'].includes(data.newsFeedStatus) ? data.newsFeedStatus : 'unknown');
  }

  return {credited, newsCoverage, printable};
})();
