// What a brief says, in one description that the post and the dashboard both print (W80). It is built from the figures of
// this run and from the stored record, and from nothing else a run may carry. Every figure stands with the day, month,
// quarter or year it is about. A section without a figure is left out: the notice at the top names what is missing.
// Where a publisher does not allow its figures to be shown, the brief links to a free page and asks a question.
const MP_BRIEF = (function () {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const QUARTERS = ['first', 'second', 'third', 'fourth'];

  // ---- Words for dates and numbers ----
  const partsOf = at => at.split('-').map(part => Number(part.replace('Q', '')));
  const monthAndDay = (month, day) => [MONTHS[month - 1].slice(0, 3), day].filter(Boolean).join(' ');
  // "Dec 28", "Nov", "third quarter" or "2025". What lies a year or more back names its year as well.
  function spoken(at, now) {
    const [year, part, day] = partsOf(at), quarter = at.includes('Q');
    if (!part) return String(year);
    const month = quarter ? part * 3 : part, name = quarter ? QUARTERS[part - 1] + ' quarter' : monthAndDay(month, day);
    const age = (now.getUTCFullYear() - year) * 12 + now.getUTCMonth() + 1 - month, before = day ? ', ' : ' ';
    return age < 12 ? name : name + before + year;
  }
  // A change that rounds to zero has no direction, and so no sign (W71).
  function signed(value, digits) {
    const text = Math.abs(value).toFixed(digits);
    if (Number(text) === 0) return text;
    return (value > 0 ? '+' : '-') + text;
  }
  const changeOf = ({value, before}, digits) => signed((value / before - 1) * 100, digits) + '%';
  const dollars = (value, digits) => '$' + value.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});

  // ---- Rows: label, value, and if there is one the change, with a note in brackets. `name` is the longer label that the
  // dashboard has room for, and `text` a line below the row. ----
  function curveWord(curve) {
    if (curve < 0) return 'inverted';
    return curve < 0.5 ? 'flat' : 'normal';
  }
  function usYields({at, y10, y2}, now) {
    const note = spoken(at, now), curve = Number((y10 - y2).toFixed(2));
    return [{label: '10Y', name: '10-year Treasury', value: y10.toFixed(2) + '%', note}, {label: '2Y', name: '2-year Treasury', value: y2.toFixed(2) + '%', note},
      {label: 'Curve', name: 'Curve, 10-year less 2-year', value: signed(curve, 2) + '%, ' + curveWord(curve), note}];
  }
  const ROWS = {
    yields: usYields,
    fedRange: ({at, low, high}, now) => [{label: 'Fed', name: 'Federal Reserve, target range', value: low.toFixed(2) + '–' + high.toFixed(2) + '%', note: 'since ' + spoken(at, now)}],
    dollar: (figure, now) => [{label: 'US dollar, Fed index', value: figure.value.toFixed(2),
      ...(figure.before ? {change: changeOf(figure, 2), note: spoken(figure.beforeAt, now) + ' to ' + spoken(figure.at, now)} : {note: spoken(figure.at, now)})}],
    gold: average('Gold', 0),
    oil: average('Oil WTI', 2),
    gdp: ({at, value}, now) => [{label: 'GDP', value: signed(value, 1) + '%', note: spoken(at, now) + ', annual rate'}],
    cpi: ({at, value}, now) => [{label: 'Consumer prices', name: 'Consumer prices (CPI)', value: signed(value, 1) + '%', note: spoken(at, now)}],
    unemployment: ({at, value}, now) => [{label: 'Unemployment', value: value.toFixed(1) + '%', note: spoken(at, now)}],
  };
  // The World Bank's average of a month, beside the month before. No arrow: it is no daily price.
  function average(name, digits) {
    return ({at, value, beforeAt, before}, now) => [{label: name + ', ' + MONTHS[partsOf(at)[1] - 1] + ' average', value: dollars(value, digits),
      note: spoken(beforeAt, now) + ' ' + dollars(before, digits)}];
  }

  const FROM_ECB = 'calculated from European Central Bank rates';
  function yuanWord(change) {
    if (!/^[+-]/.test(change)) return 'steady';
    return change.startsWith('+') ? 'weaker' : 'stronger';   // more yuan for a dollar is a weaker yuan
  }
  function yuan(figure, now) {
    const row = {label: 'USD/CNY', name: 'Yuan for one US dollar', value: figure.value.toFixed(3)};
    if (!figure.before) return [{...row, note: spoken(figure.at, now) + ', ' + FROM_ECB}];
    const change = changeOf(figure, 1);
    return [{...row, change, text: 'Yuan ' + yuanWord(change) + ' against the dollar · ' + spoken(figure.beforeAt, now) + ' to ' + spoken(figure.at, now) + ', ' + FROM_ECB}];
  }
  const CHINA_ROWS = {
    ...ROWS, yuan,
    bond: ({at, value}, now) => [{label: '10Y government bond', name: '10-year government bond', value: value.toFixed(2) + '%', note: spoken(at, now)}],
    ppi: ({at, value}, now) => [{label: 'Producer prices', name: 'Producer prices (PPI)', value: signed(value, 1) + '%', note: spoken(at, now)}],
    pmi: ({at, value}, now) => [{label: 'Factory survey', name: 'Factory survey (PMI)', value: value.toFixed(1), note: spoken(at, now)}],
    gdp: ({at, value}, now) => [{label: 'GDP', value: signed(value, 2) + '%', note: spoken(at, now)}],
    unemployment: ({at, value}, now) => [{label: 'Unemployment', value: value.toFixed(2) + '%', note: spoken(at, now)}],
  };

  // ---- Sections ----
  // The index is one publisher's measure of strain in funding, credit and markets. A value that rounds to zero is neither
  // side of its norm.
  function stress({figures: {stress: figure}, now}) {
    if (!figure) return null;
    const side = signed(figure.value, 1), strain = {'+': 'more strain than', '-': 'less strain than'}[side[0]] ?? 'about as much strain as';
    return {id: 'stress', icon: '🌡️', title: 'Global financial stress', day: spoken(figure.at, now), value: signed(figure.value, 2),
      text: 'Markets showed ' + strain + ' their historical norm, which is zero. The figures run two business days behind.',
      ask: 'What changed in borrowing conditions, and what would you check before calling this investor fear?'};
  }
  // explain: sentences that readers need for a row, each with the figures it is about.
  const table = (id, icon, title, keys, explain = []) => ({figures, rows: rowOf, now}) => {
    const rows = keys.flatMap(key => (figures[key] ? rowOf[key](figures[key], now) : []));
    const text = explain.filter(([about]) => about.some(key => figures[key])).map(([, sentence]) => sentence).join(' ');
    return rows.length ? {id, icon, title, rows, ...(text ? {text} : {})} : null;
  };
  const RATES = ['rates', '🏦', 'Rates'], MARKETS = ['markets', '💹', 'Markets'], ECONOMY = ['economy', '🏛️', 'Economy'];
  const LOOK = {id: 'look', icon: '🔎', title: 'Look it up'};
  const usLinks = () => ({...LOOK, links: [{lead: 'US shares, at FRED', items: [
    {name: 'S&P 500', url: 'https://fred.stlouisfed.org/series/SP500'}, {name: 'Dow', url: 'https://fred.stlouisfed.org/series/DJIA'}]}],
    ask: 'Did the day change what these companies earn, or only what people pay for them?'});
  // Each site allows a text link to its home page, under its own name.
  const chinaLinks = ({figures: {bond}}) => ({...LOOK, links: [
    {lead: 'China\'s shares', items: [{name: '上海证券交易所', of: 'Shanghai', url: 'https://www.sse.com.cn/'}, {name: '深圳证券交易所', of: 'Shenzhen', url: 'https://www.szse.cn/'}]},
    {lead: 'Price against earnings of the CSI 300', items: [{name: '中证指数有限公司', of: 'China Securities Index', url: 'https://www.csindex.com.cn/'}]}],
    ask: bond ? 'A 10-year government bond pays ' + bond.value.toFixed(2) + '% a year. How much more should a share offer you, and why?'
      : 'How much more than a government bond should a share offer you, and why?'});

  // The record of the AI's daily calls as it stands. The calls are paused: they were judged by index prices that we may
  // not show. A day without a call is no miss, so nothing is added and nothing is counted. This section stands alone: to
  // leave it out, take `record` out of the two lists below.
  function record({grades, now}) {
    const count = outcome => grades.filter(({result}) => result === outcome).length, hits = count('hit'), decided = hits + count('miss'), flat = count('flat');
    const last = grades.at(-1)?.scoredDate, upTo = MP_PHASE.dateLabel(last) && ', up to ' + spoken(last, now);
    const undecided = flat ? ', ' + flat + ' more too flat to judge' : '';
    const counted = decided ? hits + ' of ' + decided + ' calls right' + undecided + upTo + '. ' : '';
    return {id: 'record', icon: '🎯', title: 'Track record', text: counted + 'The AI\'s daily call rests until we may use a yardstick for it.'};
  }

  const EDITIONS = {
    US: {rows: ROWS, sections: [table(...RATES, ['yields', 'fedRange']), stress, table(...MARKETS, ['dollar', 'gold', 'oil']),
      table(...ECONOMY, ['gdp', 'cpi', 'unemployment'], [[['cpi'], 'Consumer prices: the change over twelve months.']]), usLinks, record]},
    CN: {rows: CHINA_ROWS, sections: [table(...RATES, ['bond']), table(...MARKETS, ['yuan', 'gold']),
      table(...ECONOMY, ['cpi', 'ppi', 'pmi', 'gdp', 'unemployment'], [[['cpi', 'ppi', 'gdp'], 'Prices and GDP: the change on a year earlier.'],
        [['pmi'], 'A factory survey above 50 means growth on the month before.']]), chinaLinks, record]},
  };

  // ---- What a run hands over ----
  const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
  // Only these three are read from a run's items. A run that carries anything else, such as an old one started again by
  // hand, has it neither printed nor published. Without any figure it is an outage, whatever the run says of itself.
  function readRun(items) {
    const last = key => items.map(item => item.json?.[key]).findLast(isRecord), figures = last('figures') ?? {}, list = last('officialReleases');
    const {status, missing} = last('_health') ?? {};
    return {figures, releases: Array.isArray(list?.items) && Array.isArray(list.notes) ? list : null,
      health: {status: Object.keys(figures).length ? status : 'OUTAGE', missing: Array.isArray(missing) ? missing : []}};
  }
  // The current phase's grades and calls, read and never changed.
  function stored(edition, getState) {
    try {
      const state = getState('global'), current = kept => (kept?.[edition] ?? []).filter(MP_PHASE.current);
      return {grades: current(state.mpTrackRecord), calls: current(state.mpLedger)};
    } catch { return {grades: [], calls: []}; }
  }
  function sections(edition, {figures, grades, now}) {
    const {rows, sections: list} = EDITIONS[edition];
    return list.map(section => section({figures, rows, grades, now})).filter(Boolean);
  }

  // A link's address as it may stand in the post and on the page, or null. n8n's Code step has no URL to check it with.
  const httpUrl = value => (typeof value === 'string' && /^https?:\/\/[a-z0-9.-]+(?:[/?#][^\s<>"'\\]*)?$/i.test(value) ? value : null);

  return {readRun, stored, sections, record, spoken, httpUrl};
})();
