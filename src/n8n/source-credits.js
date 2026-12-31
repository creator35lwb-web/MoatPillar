// Whom a brief credits (W80), and for what: every publisher that supplied one of its figures or releases, and nobody
// else. A reader finds each figure there by its name, with a link to the publisher's own page for it. Each publisher lets
// everyone reuse what it publishes; the terms, and the day we read them, are in CREDITS.md. The gate for the published
// file runs this code too (W89).
const MP_SOURCES = (function () {
  const CC_BY = {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'};

  // ---- Where a reader finds a figure (W90) ----
  // Each of these gives, for a figure, its name in the credits and the publisher's page for it. That is the page of its own
  // release or month where the brief knows it. The name says so where a page shows the newest release, whichever that is:
  // later it will show another one than the brief's. And it names the file and the month where the page only leads there.
  const place = (name, url) => () => [name, url];
  const newestRelease = (name, url) => place(name + ' (newest release)', url);
  // instead: the page that stands in where its own is not known, and what that one shows.
  const ownRelease = (name, [shows, url]) => ({page}) => (page ? [name, page] : [name + ' (' + shows + ')', url]);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyAverage = name => ({at}) => [name + ' (Pink Sheet, ' + MONTHS[Number(at.slice(5)) - 1] + ' ' + at.slice(0, 4) + ')', 'https://www.worldbank.org/en/research/commodity-markets'];
  const treasuryMonth = ({at}) => ['Treasury yields', 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value_month=' + at.slice(0, 7).replace('-', '')];
  const chinaByYear = (name, indicator) => place(name, 'https://data.worldbank.org/indicator/' + indicator + '?locations=CN');

  // supplies: its figures. publisher: the name its releases carry. note: what a reader should know of its pages. accessed:
  // it asks for the day we read it.
  const BONDS = 'https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=cn_ZH&nameType=1', BUREAU_LIST = ['list of releases', 'https://www.stats.gov.cn/sj/zxfb/'];
  const WORLD_BANK = {name: 'World Bank', url: 'https://www.worldbank.org/', licence: CC_BY};
  const SOURCES = {
    US: [
      {name: 'Federal Reserve', url: 'https://www.federalreserve.gov/', publisher: 'Federal Reserve', supplies: {
        fedRange: place('Fed target range', 'https://www.federalreserve.gov/monetarypolicy/openmarket.htm'), dollar: newestRelease('dollar index', 'https://www.federalreserve.gov/releases/h10/current/')}},
      {name: 'US Treasury', url: 'https://home.treasury.gov/', supplies: {yields: treasuryMonth}},
      {name: 'Office of Financial Research', url: 'https://www.financialresearch.gov/', accessed: true, supplies: {
        stress: place('financial stress', 'https://www.financialresearch.gov/financial-stress-index/')}},
      {name: 'US Bureau of Economic Analysis', url: 'https://www.bea.gov/', publisher: 'BEA', supplies: {
        gdp: ownRelease('GDP', ['newest release', 'https://www.bea.gov/data/gdp/gross-domestic-product'])}},
      {name: 'US Census Bureau', url: 'https://www.census.gov/economic-indicators/', publisher: 'Census Bureau'},
      {...WORLD_BANK, supplies: {gold: monthlyAverage('gold'), oil: monthlyAverage('oil')}},
      // The department asks for this sentence, word for word, wherever figures from its data service are shown.
      {name: 'US Bureau of Labor Statistics', url: 'https://www.bls.gov/', publisher: 'BLS', accessed: true, supplies: {
        cpi: newestRelease('consumer prices', 'https://www.bls.gov/news.release/cpi.nr0.htm'), unemployment: newestRelease('unemployment', 'https://www.bls.gov/news.release/empsit.nr0.htm')},
        statement: 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.'},
    ],
    CN: [
      {name: '中华人民共和国财政部 (Ministry of Finance)', url: BONDS, supplies: {bond: place('government bond yield', BONDS)}},
      // The bureau asks for a visible credit that names its website.
      {name: 'National Bureau of Statistics of China (www.stats.gov.cn)', url: 'https://www.stats.gov.cn/', publisher: 'National Bureau of Statistics', note: 'releases in Chinese', supplies: {
        cpi: ownRelease('consumer prices', BUREAU_LIST), ppi: ownRelease('producer prices', BUREAU_LIST), pmi: ownRelease('manufacturing PMI', BUREAU_LIST)}},
      // The bank publishes its rates against the euro: the yuan against the dollar is calculated from two of them.
      {name: 'European Central Bank', url: 'https://www.ecb.europa.eu/', supplies: {
        yuan: place('yuan (our cross-rate)', 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html')}},
      {...WORLD_BANK, supplies: {gold: monthlyAverage('gold'), gdp: chinaByYear('annual real GDP growth', 'NY.GDP.MKTP.KD.ZG'),
        unemployment: chinaByYear('annual unemployment, ILO estimate', 'SL.UEM.TOTL.ZS')}},
    ],
  };

  function credited(edition, {figures, releases, now}) {
    const listed = new Set((releases?.items ?? []).map(({publisher}) => publisher));
    // What a publisher supplied to this brief. A release has a link of its own where it is listed.
    function suppliedBy({supplies = {}, publisher}) {
      const shown = Object.keys(supplies).filter(key => figures[key]).map(key => supplies[key](figures[key]));
      if (listed.has(publisher)) shown.push(['releases']);
      return shown.map(([name, url], i) => ({name: i ? name : name[0].toUpperCase() + name.slice(1), ...(url ? {url} : {})}));
    }
    // The brief's own day, in Malaysia.
    const accessed = 'accessed ' + now.toLocaleDateString('en-US', {timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', year: 'numeric'});
    return SOURCES[edition].map(source => ({...source, supplied: suppliedBy(source), note: source.accessed ? accessed : source.note})).filter(({supplied}) => supplied.length)
      .map(({supplied, name, url, note, licence, statement}) => ({supplied, name, url, ...(note ? {note} : {}), ...(licence ? {licence} : {}), ...(statement ? {statement} : {})}));
  }
  // The publishers whose releases a brief of this edition may list, by the name that a release carries.
  const releasedBy = edition => SOURCES[edition].map(({publisher}) => publisher).filter(Boolean);
  return {credited, releasedBy};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_SOURCES;
