// Whom a brief credits (W80): every publisher that supplied one of its figures or releases, and nobody else. Each one
// lets everyone reuse what it publishes; the terms, and the day we read them, are in CREDITS.md. The gate for the
// published file runs this code too (W89).
const MP_SOURCES = (function () {
  const CC_BY = {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'};
  // figures: what it supplies. publisher: the name its releases carry. accessed: it asks for the day we read it.
  const PRICES = {name: 'World Bank', url: 'https://www.worldbank.org/en/research/commodity-markets', licence: CC_BY};
  const SOURCES = {
    US: [
      {name: 'Federal Reserve', url: 'https://www.federalreserve.gov/', figures: ['fedRange', 'dollar'], publisher: 'Federal Reserve'},
      {name: 'US Treasury', url: 'https://home.treasury.gov/', figures: ['yields']},
      {name: 'Office of Financial Research', url: 'https://www.financialresearch.gov/financial-stress-index/', figures: ['stress'], accessed: true},
      {name: 'US Bureau of Economic Analysis', url: 'https://www.bea.gov/', figures: ['gdp'], publisher: 'BEA'},
      {name: 'US Census Bureau', url: 'https://www.census.gov/economic-indicators/', publisher: 'Census Bureau'},
      {...PRICES, figures: ['gold', 'oil']},
      // The department asks for this sentence, word for word, wherever figures from its data service are shown.
      {name: 'US Bureau of Labor Statistics', url: 'https://www.bls.gov/', figures: ['cpi', 'unemployment'], publisher: 'BLS', accessed: true,
        statement: 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.'},
    ],
    CN: [
      {name: '中华人民共和国财政部 (Ministry of Finance)', url: 'https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=cn_ZH&nameType=1', figures: ['bond']},
      // The bureau asks for a visible credit that names its website.
      {name: 'National Bureau of Statistics of China (www.stats.gov.cn)', url: 'https://www.stats.gov.cn/', figures: ['cpi', 'ppi', 'pmi'], publisher: 'National Bureau of Statistics'},
      {name: 'European Central Bank', url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html', figures: ['yuan']},
      {...PRICES, url: 'https://data.worldbank.org/country/china', figures: ['gold', 'gdp', 'unemployment']},
    ],
  };

  function credited(edition, {figures, releases, now}) {
    const listed = new Set((releases?.items ?? []).map(({publisher}) => publisher));
    // The brief's own day, in Malaysia.
    const accessed = 'accessed ' + now.toLocaleDateString('en-US', {timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', year: 'numeric'});
    return SOURCES[edition].filter(({figures: keys = [], publisher}) => keys.some(key => figures[key]) || listed.has(publisher))
      .map(({name, url, licence, statement, accessed: dated}) => ({name, url, ...(dated ? {note: accessed} : {}), ...(licence ? {licence} : {}), ...(statement ? {statement} : {})}));
  }
  // The publishers whose releases a brief of this edition may list, by the name that a release carries.
  const releasedBy = edition => SOURCES[edition].map(({publisher}) => publisher).filter(Boolean);
  return {credited, releasedBy};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_SOURCES;
