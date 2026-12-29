// Who this brief may credit, and what became of its news (W76, W77). On 2026-12-28 Google News refused the China
// edition's request: the brief had no headlines, did not say so, and still listed Google News as a source.
// A source is credited only when something in the brief came from it.
const MP_SOURCES = (function () {
  // name: on the dashboard. short: in the post, where it differs. readings: the values it supplies. publisher: the
  // name its official releases carry.
  const ROWS = {
    US: data => [
      {name: 'CNN Fear & Greed', readings: ['fearGreedValue']},
      {name: 'FRED', readings: ['gdpValue', 'cpiValue', 'unemploymentValue', 'fedRateValue', 'treasury10Y', 'treasury2Y', 'buffettIndicator']},
      {name: 'U.S. Bureau of Economic Analysis', short: 'BEA', publisher: 'BEA'},
      {name: 'U.S. Census Bureau', short: 'Census Bureau', publisher: 'Census Bureau'},
      {name: 'Federal Reserve', publisher: 'Federal Reserve'},
      {name: 'Yahoo Finance', readings: ['sp500', 'dowJones', 'vix', 'gold', 'oil', 'dxy', 'btc', 'buffettIndicator'], watchlist: true},
      // The CAPE source is the one this run used: multpl.com, or Shiller's own E10 as the backup (W34).
      {name: data.shillerSource || 'multpl.com', readings: ['shillerPE']},
    ],
    CN: data => {
      // The monthly CPI is the NBS's; the World Bank's annual figure stands in when the NBS did not answer (W32).
      const monthlyCpi = data.cpiSource === 'NBS';
      return [
        {name: 'Yahoo Finance', readings: ['csi300', 'sseComposite', 'szseComponent', 'hangSeng', 'gold', 'usdCny'], watchlist: true},
        // The CSI 300's change is measured from this company's own previous close (W38).
        {name: 'China Securities Index Co.', short: 'CSI', readings: ['csi300PE', 'csi300Turnover', 'csi300VsMa200', 'csi300Change']},
        {name: 'ChinaBond', readings: ['cgb10Y']},
        {name: 'NIFC', readings: ['lpr1Y', 'lpr5Y']},
        // The bureau welcomes free reuse and asks for a visible credit that names its website (read 2026-12-29).
        {name: 'National Bureau of Statistics of China (www.stats.gov.cn)', short: 'NBS (www.stats.gov.cn)',
          publisher: 'National Bureau of Statistics', readings: ['ppiValue', 'pmiValue', ...(monthlyCpi ? ['cpiValue'] : [])]},
        {name: 'World Bank', readings: ['gdpValue', 'unemploymentValue', ...(monthlyCpi ? [] : ['cpiValue'])]},
      ];
    },
  };

  const hasHeadlines = data => Array.isArray(data.headlinesList) && data.headlinesList.some(MP_POLICY.isUsableHeadline);
  const hasWatchlist = data => Array.isArray(data.stockDetails) && data.stockDetails.some(stock => MP_POLICY.isUsableFact(stock?.change));
  const released = data => (Array.isArray(data.releases) ? data.releases : []).map(release => release?.publisher);
  const supplied = (row, data) => (row.readings ?? []).some(key => MP_POLICY.isUsableFact(data[key], key))
    || (!!row.watchlist && hasWatchlist(data)) || (!!row.publisher && released(data).includes(row.publisher));
  const credited = (data, edition) => ROWS[edition](data).filter(row => supplied(row, data))
    .map(row => ({name: row.name, short: row.short || row.name}));

  // What the official publishers gave this brief. delivered: at least one new release. quiet: all of them were read,
  // and none had a main release. partial: none found, and `unread` names who could not be read. failed: nobody could
  // be read. unknown: the run kept no record of it.
  const WHO = {US: 'the Federal Reserve, BLS, BEA or the Census Bureau', CN: 'the National Bureau of Statistics'};
  function newsCoverage(data) {
    const {read, unread = [], seen = {}} = data.releasesRead ?? {};
    const also = Array.isArray(data.releasesAlso) ? data.releasesAlso : [];
    const outcome = status => ({status, unread, also, seen});
    if (hasHeadlines(data)) return outcome('delivered');
    if (read) return outcome(unread.length ? 'partial' : 'quiet');
    const failures = Array.isArray(data._health?.failed) ? data._health.failed : [];
    return outcome(data.releasesRead || failures.some(failure => failure?.source === 'Official releases') ? 'failed' : 'unknown');
  }

  return {credited, newsCoverage, WHO};
})();
