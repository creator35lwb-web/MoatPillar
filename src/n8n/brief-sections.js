// What a brief says, in one description that the post and the dashboard both print (W80). It is built from the figures of
// this run and from the stored record, and from nothing else a run may carry. Every figure stands with the day, month,
// quarter or year it is about. A section without a figure is left out: the notice at the top names what is missing.
// Where a publisher does not allow its figures to be shown, the brief links to a free page and asks a question.
// The gate for the published file runs this code too (W89): .github/scripts/validate-brief.mjs.
const MP_BRIEF = (function () {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAY = 86400000;
  const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);

  // ---- Days and periods: 2026-12-28, 2026-11, 2026-Q3 or 2025 ----
  const PERIODS = {day: /^\d{4}-\d{2}-\d{2}$/, month: /^\d{4}-(?:0[1-9]|1[0-2])$/, quarter: /^\d{4}-Q[1-4]$/, year: /^\d{4}$/};
  const partsOf = at => at.split('-').map(part => Number(part.replace('Q', '')));
  // The start of a period's last day, or NaN for what is no such period.
  function lastDay(at, period) {
    if (typeof at !== 'string' || !PERIODS[period].test(at)) return Number.NaN;
    const [year, part = 12, day] = partsOf(at);
    if (!day) return Date.UTC(year, period === 'quarter' ? part * 3 : part, 0);
    const time = Date.UTC(year, part - 1, day);
    return new Date(time).toISOString().startsWith(at) ? time : Number.NaN;
  }
  // "Dec 28", "Nov 2026" or "2025". A day that lies a year or more back names its year as well.
  function spoken(at, now) {
    const [year, month, day] = partsOf(at);
    if (!month) return String(year);
    const name = MONTHS[month - 1].slice(0, 3), age = (now.getUTCFullYear() - year) * 12 + now.getUTCMonth() + 1 - month;
    if (!day) return name + ' ' + year;
    return name + ' ' + day + (age < 12 ? '' : ', ' + year);
  }
  // A quarter's growth is measured from the quarter before: "Q2 to Q3 2026".
  function betweenQuarters(at) {
    const [year, quarter] = partsOf(at), before = quarter === 1 ? 'Q4 ' + (year - 1) : 'Q' + (quarter - 1);
    return before + ' to Q' + quarter + ' ' + year;
  }
  // The brief's own day, in Malaysia.
  const dateLabel = now => now.toLocaleDateString('en-US', {timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'});

  // ---- Numbers ----
  // A change that rounds to zero has no direction, and so no sign (W71).
  function signed(value, digits) {
    const text = Math.abs(value).toFixed(digits);
    if (Number(text) === 0) return text;
    return (value > 0 ? '+' : '-') + text;
  }
  // Which side of a line a value lies on, as far as the brief shows it: '+', '-', or neither.
  const sideOf = (value, words) => words[signed(value, 1)[0]] ?? words.none;
  const changeOf = ({value, before}, digits) => signed((value / before - 1) * 100, digits) + '%';
  const dollars = (value, digits) => '$' + value.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});

  // ---- Rows: a label, a value with its unit, and if there is one the change, with a note in brackets and `text` below ----
  function yieldRows({at, y10, y2}, now) {
    const note = spoken(at, now);
    return [{label: '10-year Treasury', value: y10.toFixed(2) + '%', note}, {label: '2-year Treasury', value: y2.toFixed(2) + '%', note},
      {label: '10-year less 2-year', value: signed(y10 - y2, 2) + ' percentage points', note}];
  }
  // A level with the change since the day before, between the two days that it names.
  function dollarRows(figure, now) {
    const row = {label: 'US dollar, Fed broad index', value: figure.value.toFixed(2)};
    if (!figure.before) return [{...row, note: spoken(figure.at, now)}];
    return [{...row, change: changeOf(figure, 2), note: spoken(figure.beforeAt, now) + ' to ' + spoken(figure.at, now)}];
  }
  // More yuan for a dollar is a weaker yuan.
  const CROSS_RATE = 'a cross-rate that we calculate from the European Central Bank\'s euro rates';
  function yuanRows(figure, now) {
    const row = {label: 'Yuan per US dollar', value: figure.value.toFixed(3)};
    if (!figure.before) return [{...row, note: spoken(figure.at, now) + ', ' + CROSS_RATE}];
    const change = changeOf(figure, 1), word = {'+': 'weaker', '-': 'stronger'}[change[0]] ?? 'steady';
    return [{...row, change, text: 'Yuan ' + word + ' against the dollar · ' + spoken(figure.beforeAt, now) + ' to ' + spoken(figure.at, now) + ' · ' + CROSS_RATE}];
  }
  // The World Bank's average of a month, beside the month before. No arrow: it is no daily price.
  const averageOf = at => MONTHS[partsOf(at)[1] - 1] + ' average';
  const average = (name, unit, digits) => ({at, value, beforeAt, before}) => [{label: name + ', ' + averageOf(at), value: dollars(value, digits) + ' per ' + unit,
    ...(before ? {note: averageOf(beforeAt) + ' ' + dollars(before, digits)} : {})}];
  const yearlyChange = name => ({at, value}, now) => [{label: name + ', 12-month change', value: signed(value, 1) + '%', note: spoken(at, now)}];

  // ---- What a brief may show ----
  // One definition for each figure (W89): its name when it is missing, the kind of period it is about, for how many days
  // after that period it may still be shown, its numbers with the lowest and the highest that each can be, and its rows.
  // pair: it may come with the level before it. words: what else it may carry, and in which form. released: whose release
  // it waits for, so that Economy and the list of releases never tell two stories.
  // early: how many days before its month is over it can come out. The PMI does on the last day, or before a holiday.
  // page: the address of its own release, for the credits.
  const RATE = [0, 25], BUREAU_PAGE = {page: /^https:\/\/www\.stats\.gov\.cn\/sj\/zxfb\/\d{6}\/t\d{8}_\d+\.html$/};
  const GOLD = {name: 'gold', period: 'month', days: 100, numbers: {value: [1, 1e6]}, pair: true, rows: average('Gold', 'troy ounce', 0)};
  const US = {
    yields: {name: 'Treasury yields', period: 'day', days: 7, numbers: {y10: RATE, y2: RATE}, rows: yieldRows},
    fedRange: {name: 'Fed target range', period: 'day', days: Infinity, numbers: {low: RATE, high: RATE}, fits: ({low, high}) => low < high && high - low <= 1,
      rows: ({at, low, high}, now) => [{label: 'Fed target range', value: low.toFixed(2) + '–' + high.toFixed(2) + '%', note: 'since ' + spoken(at, now)}]},
    stress: {name: 'financial stress', period: 'day', days: 14, numbers: {value: [-100, 100]}},
    dollar: {name: 'dollar index', period: 'day', days: 16, numbers: {value: [20, 500]}, pair: true, rows: dollarRows},
    gold: GOLD,
    oil: {...GOLD, name: 'oil', rows: average('Oil WTI', 'barrel', 2)},
    gdp: {name: 'GDP', period: 'quarter', days: 250, numbers: {value: [-50, 50]}, released: 'BEA',
      words: {estimate: /^(?:advance|initial|updated|second|third)$/, page: /^https:\/\/www\.bea\.gov\/news\/\d{4}\/[\w-]+$/},
      rows: ({at, value, estimate}) => [{label: 'Real GDP, annualized rate', value: signed(value, 1) + '%', note: betweenQuarters(at) + (estimate ? ', ' + estimate + ' estimate' : '')}]},
    cpi: {name: 'consumer prices', period: 'month', days: 200, numbers: {value: [-20, 50]}, released: 'BLS', rows: yearlyChange('Consumer prices')},
    unemployment: {name: 'unemployment', period: 'month', days: 200, numbers: {value: [0.1, 60]}, released: 'BLS',
      rows: ({at, value}, now) => [{label: 'Unemployment rate', value: value.toFixed(1) + '%', note: spoken(at, now)}]},
  };
  const CHINA = {
    bond: {name: 'government bond yield', period: 'day', days: 14, numbers: {value: RATE},
      rows: ({at, value}, now) => [{label: '10-year government bond yield', value: value.toFixed(2) + '%', note: spoken(at, now)}]},
    yuan: {name: 'yuan', period: 'day', days: 7, numbers: {value: [1, 100]}, pair: true, rows: yuanRows},
    gold: GOLD,
    cpi: {name: 'consumer prices', period: 'month', days: 200, numbers: {value: [-15, 15]}, words: BUREAU_PAGE, rows: yearlyChange('Consumer prices')},
    ppi: {name: 'producer prices', period: 'month', days: 200, numbers: {value: [-15, 15]}, words: BUREAU_PAGE, rows: yearlyChange('Producer prices')},
    pmi: {name: 'manufacturing PMI', period: 'month', days: 200, early: 11, numbers: {value: [30, 70]}, words: BUREAU_PAGE,
      rows: ({at, value}, now) => [{label: 'Manufacturing PMI', value: value.toFixed(1), note: spoken(at, now)}]},
    gdp: {name: 'GDP', period: 'year', days: 1000, numbers: {value: [-50, 60]},
      rows: ({at, value}) => [{label: 'Real GDP, yearly change', value: signed(value, 2) + '%', note: at + ' on ' + (Number(at) - 1)}]},
    unemployment: {name: 'unemployment', period: 'year', days: 1000, numbers: {value: [0.1, 60]},
      rows: ({at, value}) => [{label: 'Unemployment rate, modeled ILO estimate', value: value.toFixed(2) + '%', note: at}]},
  };

  // The figure with the fields of its definition and no others, or null if it does not fit. Of two levels that lie this
  // far apart one is broken, and nothing says which (W27).
  const within = (value, [low, high]) => typeof value === 'number' && value >= low && value <= high;
  function pairOf({period, pair}, {value, beforeAt, before}, ended) {
    if (!pair || (before === undefined && beforeAt === undefined)) return {};
    return lastDay(beforeAt, period) < ended && within(before, [value / 2, value * 2]) ? {beforeAt, before} : null;
  }
  function fitted(rule, figure, now) {
    const {period, days, early = 0, numbers, words = {}, fits = () => true} = rule, ended = lastDay(figure?.at, period), age = Math.floor((now - ended) / DAY);
    if (!(age >= -early && age <= days) || !fits(figure)) return null;
    if (!Object.entries(numbers).every(([name, range]) => within(figure[name], range))) return null;
    const before = pairOf(rule, figure, ended), kept = [...Object.keys(numbers), ...Object.keys(words).filter(name => words[name].test(figure[name]))];
    return before && {at: figure.at, ...Object.fromEntries(kept.map(name => [name, figure[name]])), ...before};
  }

  // ---- Sections ----
  // The index is one publisher's measure of strain in funding, credit and markets. A value that rounds to zero is neither
  // side of its average.
  function stress({figures: {stress: figure}, now}) {
    if (!figure) return null;
    return {id: 'stress', icon: '🌡️', title: 'Global financial stress', day: spoken(figure.at, now), value: signed(figure.value, 2),
      text: sideOf(figure.value, {'+': 'Above', '-': 'Below', none: 'Close to'}) + ' the index\'s historical average, which is zero. One reading does not show a change since the day before, '
        + 'and the index runs two business days behind.',
      ask: 'What evidence about the terms of a business loan would you want before saying credit had become easier to obtain?'};
  }
  // explain: what readers need to know of a row, from the figures.
  const table = (id, icon, title, keys, explain = () => null) => ({figures, rules, now}) => {
    const rows = keys.flatMap(key => (figures[key] ? rules[key].rows(figures[key], now) : [])), text = explain(figures);
    return rows.length ? {id, icon, title, rows, ...(text ? {text} : {})} : null;
  };
  const RATES = ['rates', '🏦', 'Rates'], MARKETS = ['markets', '💹', 'Markets'], ECONOMY = ['economy', '🏛️', 'Economy'];
  const surveyOf = ({pmi}) => pmi && 'The PMI was ' + sideOf(pmi.value - 50, {'+': 'above', '-': 'below', none: 'at'})
    + ' 50, the survey\'s line between expansion and contraction on the month before. It does not measure how much output grew.';

  const LOOK = {id: 'look', icon: '🔎', title: 'Look it up'};
  const usLinks = () => ({...LOOK, links: [{lead: 'US shares, at FRED', items: [
    {name: 'S&P 500', url: 'https://fred.stlouisfed.org/series/SP500'}, {name: 'Dow', url: 'https://fred.stlouisfed.org/series/DJIA'}]}],
    ask: 'If a share price moved, which filing would you check for a change in the company\'s earning power? What else could explain the move?'});
  // Each site allows a text link to its home page, under its own name.
  const chinaLinks = ({figures: {bond}, now}) => ({...LOOK, links: [
    {lead: 'China\'s shares', items: [{name: '上海证券交易所', of: 'Shanghai', url: 'https://www.sse.com.cn/'}, {name: '深圳证券交易所', of: 'Shenzhen', url: 'https://www.szse.cn/'}]},
    {lead: 'Price against earnings of the CSI 300', items: [{name: '中证指数有限公司', of: 'China Securities Index', url: 'https://www.csindex.com.cn/'}]}],
    ask: bond ? 'China\'s 10-year government bond yield was ' + bond.value.toFixed(2) + '% on ' + spoken(bond.at, now) + '. A company\'s cash flows are less certain. '
      + 'What would you want to know about its customers, debt and equipment costs before comparing it with a bond?'
      : 'Can a business show a profit and still struggle to make its next payment? Which date and which account would you check?'});

  // The record of the AI's daily calls as it stood when they were paused: they were judged by index prices that we may not
  // show. A day without a call is no miss, so nothing is added and nothing is counted. The page shows it, and
  // so does the Weekly of a week that still has a call. A daily post hands over no calls, and so leaves it out.
  const dayOrNone = at => (Number.isNaN(lastDay(at, 'day')) ? '' : at);
  function summary(grades) {
    const count = outcome => grades.filter(({result}) => result === outcome).length;
    return {status: 'paused', since: dayOrNone(grades[0]?.priorDate), upTo: dayOrNone(grades.at(-1)?.scoredDate), hits: count('hit'), misses: count('miss'), flat: count('flat')};
  }
  function record({calls, now}) {
    if (!calls) return null;
    const {since, upTo, hits, misses, flat} = calls, decided = hits + misses, span = since && upTo ? ' from ' + spoken(since, now) + ' to ' + spoken(upTo, now) : '';
    const score = 'Cumulative score' + span + ': ' + hits + ' of ' + decided + ' calls right' + (flat ? ', ' + flat + ' more too flat to judge' : '') + '.';
    return {id: 'record', icon: '🎯', title: 'Track record', text: 'Daily AI calls are paused.' + (decided ? ' The figures below cover past calls only.\n' + score : '')};
  }

  const EDITIONS = {
    US: {rules: US, sections: [table(...RATES, ['yields', 'fedRange']), stress, table(...MARKETS, ['dollar', 'gold', 'oil']), table(...ECONOMY, ['gdp', 'cpi', 'unemployment']), usLinks, record]},
    // The World Bank's figures for a whole year are no news of the month, and stand apart.
    CN: {rules: CHINA, sections: [table(...RATES, ['bond']), table(...MARKETS, ['yuan', 'gold']), table(...ECONOMY, ['cpi', 'ppi', 'pmi'], surveyOf),
      table('background', '📚', 'Annual background', ['gdp', 'unemployment']), chinaLinks, record]},
  };
  // calls: the summary of the record, for the page only.
  function sections(edition, {figures, calls, now}) {
    const {rules, sections: list} = EDITIONS[edition];
    return list.map(section => section({figures, rules, calls, now})).filter(Boolean);
  }

  // ---- What a run hands over ----
  // Why a figure does not stand in this brief, whatever its number: the list of releases names it, as one whose release is
  // open or as an old answer. GDP, consumer prices and unemployment of the US wait as well without a list, with one that
  // failed, and with one that names their publisher or themselves among its gaps (W90).
  function waits(key, {name, released}, releases) {
    const open = gap => gap === released || (`${gap}`.startsWith(released + ' (') && gap.includes(name));
    if (Object.hasOwn(releases?.pending ?? {}, key)) return true;
    return !!released && (!releases || releases.status === 'failed' || (releases.gaps ?? []).some(open));
  }
  // The figures of a brief, checked before the post is sent and before the file is written (W89): those that fit their
  // definition and need not wait. The others are named as missing.
  function settled(edition, {figures: given, releases, status}, now) {
    const {rules} = EDITIONS[edition], figures = {}, missing = [];
    for (const [key, rule] of Object.entries(rules)) {
      const figure = waits(key, rule, releases) ? null : fitted(rule, given?.[key], now);
      if (figure) figures[key] = figure; else missing.push(rule.name);
    }
    const said = missing.length ? 'DEGRADED' : 'OK', read = Object.keys(figures).length > 0 && ['OK', 'DEGRADED'].includes(status);
    return {figures, health: {status: read ? said : 'OUTAGE', missing}};
  }
  // Only these three are read from a run's items. A run that carries anything else, such as an old one started again by
  // hand, has it neither printed nor published. Without any figure it is an outage, whatever the run says of itself.
  function readRun(edition, items, now) {
    const last = key => items.map(item => item.json?.[key]).findLast(isRecord), list = last('officialReleases');
    const releases = [list?.items, list?.notes, list?.gaps ?? []].every(Array.isArray) && isRecord(list.pending ?? {}) ? list : null;
    return {releases, ...settled(edition, {figures: last('figures'), releases, status: last('_health')?.status}, now)};
  }
  // The current phase's grades and calls, read and never changed.
  function stored(edition, getState) {
    try {
      const state = getState('global'), current = kept => (kept?.[edition] ?? []).filter(MP_PHASE.current);
      return {grades: current(state.mpTrackRecord), calls: current(state.mpLedger)};
    } catch { return {grades: [], calls: []}; }
  }

  // A link's address as it may stand in the post and on the page, or null. n8n's Code step has no URL to check it with.
  const httpUrl = value => (typeof value === 'string' && /^https?:\/\/[a-z0-9.-]+(?:[/?#][^\s<>"'\\]*)?$/i.test(value) ? value : null);

  return {readRun, settled, stored, summary, sections, record, spoken, dateLabel, httpUrl};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_BRIEF;
