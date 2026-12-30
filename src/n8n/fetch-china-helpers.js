// Parsers for China's official sources (W32): China Securities Index Co., ChinaBond, the National
// Interbank Funding Center and the National Bureau of Statistics. Each returns null when the page
// does not carry what it should, so the caller records a failure and the field stays N/A. No key.
// Tags are removed by scanning once, character by character, so a hostile page cannot slow the run.
function stripTags(html) {
  let out = '', inTag = false;
  for (const ch of String(html)) {
    if (ch === '<') { inTag = true; out += ' '; }
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}
const collapse = text => text.replaceAll(/\s+/g, ' ');
function parseCsiPerformance(perf) {
  const rows = (perf && Array.isArray(perf.data) ? perf.data : [])
    .filter(r => r && typeof r.close === 'number' && Number.isFinite(r.close) && /^\d{8}$/.test(String(r.tradeDate)))
    .sort((a, b) => String(a.tradeDate).localeCompare(String(b.tradeDate)));
  // Holiday rows repeat the previous session's figures; keep one row per session.
  const sessions = rows.filter((r, i) => i === 0 || r.close !== rows[i - 1].close || r.tradingVol !== rows[i - 1].tradingVol);
  if (!sessions.length) return null;
  const isoDate = value => String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  // The trailing P/E (`peg`) is published after the session, so the latest row often lacks it;
  // the latest row that has one carries its own date.
  const withPE = sessions.filter(r => typeof r.peg === 'number' && r.peg >= 5 && r.peg <= 40);
  const latest = sessions[sessions.length - 1];
  const out = {
    sessions: sessions.length,
    close: latest.close,
    closeDate: isoDate(latest.tradeDate),
    pe: withPE.length ? withPE[withPE.length - 1].peg : null,
    peDate: withPE.length ? isoDate(withPE[withPE.length - 1].tradeDate) : null,
    // CSI reports turnover in 100 million CNY; shown in billions.
    turnoverBn: typeof latest.tradingValue === 'number' && latest.tradingValue >= 10 && latest.tradingValue <= 100000 ? latest.tradingValue / 10 : null,
    vsMa200: null,
    maSignal: null,
  };
  if (sessions.length >= 200) {
    const closes = sessions.map(r => r.close);
    const average = n => closes.slice(-n).reduce((a, b) => a + b, 0) / n;
    const ma200 = average(200), ma50 = average(50);
    out.vsMa200 = (closes[closes.length - 1] / ma200 - 1) * 100;
    out.maSignal = ma50 > ma200 ? 'Golden Cross' : 'Death Cross';
  }
  return out;
}

// The history query returns an HTML table whose row 中债国债收益率曲线 holds, in order,
// the date and the 3M, 6M, 1Y, 3Y, 5Y, 7Y, 10Y and 30Y yields, newest first.
function parseChinaBondCurve(html) {
  if (typeof html !== 'string') return null;
  // Rows and cells are split on their closing tags, so the scan is linear in the page's length.
  for (const row of html.split('</tr>')) {
    const cells = row.split('</td>').slice(0, -1).map(cell => stripTags(cell).replaceAll('&nbsp;', ' ').trim());
    if (cells[0] !== '中债国债收益率曲线' || !/^\d{4}-\d{2}-\d{2}$/.test(cells[1] || '')) continue;
    const y10 = Number(cells[8]);
    if (Number.isFinite(y10) && y10 > 0 && y10 < 10) return { date: cells[1], y10 };
  }
  return null;
}

// NIFC returns the Loan Prime Rate fixings newest first: {"5Y":"3.50","1Y":"3.00","showDateCN":"2026-09-20"}.
function parseLpr(json) {
  const records = json && Array.isArray(json.records) ? json.records : [];
  for (const record of records) {
    if (!record || !/^\d{4}-\d{2}-\d{2}$/.test(String(record.showDateCN || ''))) continue;
    const lpr1Y = Number(record['1Y']), lpr5Y = Number(record['5Y']);
    if ([lpr1Y, lpr5Y].every(v => Number.isFinite(v) && v > 0 && v < 10)) return { date: record.showDateCN, lpr1Y, lpr5Y };
  }
  return null;
}

// Yuan per US dollar, calculated from the European Central Bank's daily reference rates (W71, W80): yuan per euro
// divided by dollars per euro, on the days that carry both. The bank asks to be named, and that a calculation be
// called one. It rounds each rate to four decimals, so the level is right to about 0.0004 yuan and the change to about
// 0.01%: with two decimals the direction would have been uncertain on 6 of the 62 days before 2026-12-29, with one
// decimal on none.
const ECB_RATES_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
function ecbYuanDays(xml) {
  return String(xml).split('<Cube time="').slice(1).map(part => {
    const rate = currency => Number(part.split('currency="' + currency + '" rate="')[1]?.split('"')[0]);
    const usd = rate('USD'), cny = rate('CNY');
    return { date: part.slice(0, 10), usd, cny, yuan: Number((cny / usd).toFixed(6)) };
  }).filter(day => day.usd > 0 && day.cny > 0 && !Number.isNaN(Date.parse(day.date)))
    .sort((a, b) => b.date.localeCompare(a.date));
}
// The newest rate of the last week and the one before it, in the shape of a session pair (market-sessions.js).
// The bank skips its own holidays, so the two can lie days apart: the label gives both dates.
function ecbYuan(xml, now) {
  const DAY = 86400000, today = new Date(now).toISOString().slice(0, 10);
  const days = ecbYuanDays(xml).filter(day => day.date <= today);
  const within = (from, to) => Date.parse(to) - Date.parse(from) <= 7 * DAY;
  const [latest, before] = days;
  const out = { ok: false, change: 'N/A', session: null, close: null, prevSession: null, prevClose: null, reason: '',
    source: 'calculated from European Central Bank euro reference rates' };
  if (!latest) return { ...out, reason: 'no rates in the answer' };
  if (!within(latest.date, today)) return { ...out, reason: 'the newest rate is from ' + latest.date };
  const level = { ...out, session: latest.date, close: latest.yuan };
  if (!before || !within(before.date, latest.date)) return { ...level, reason: 'no rate in the week before ' + latest.date };
  // October's guard (W27): of two rates this far apart one is broken, and nothing says which.
  if (!(before.yuan > latest.yuan / 2 && before.yuan < latest.yuan * 2)) return { ...out, reason: 'the rates of ' + before.date + ' and ' + latest.date + ' do not fit together' };
  const pct = (latest.yuan / before.yuan - 1) * 100;
  return { ...level, ok: true, change: (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%', prevSession: before.date, prevClose: before.yuan,
    source: out.source + ': ' + latest.cny + ' and ' + latest.usd + ', before ' + before.cny + ' and ' + before.usd };
}
// What the line stands on: the day of the level, and with a change the day it is measured from.
function ecbYuanLabel(dated) {
  const named = isoDay => CN_MONTHS[Number(isoDay.slice(5, 7)) - 1] + ' ' + Number(isoDay.slice(8));
  return (dated.ok ? named(dated.prevSession) + ' to ' : '') + named(dated.session) + ', calculated from European Central Bank rates';
}

// The NBS release listing (stats.gov.cn/sj/zxfb/) titles its CPI and PPI releases with the
// year-on-year figure ("2026年9月份居民消费价格同比上涨0.9%"); the PMI release is linked by title.
function parseNbsListing(html) {
  if (typeof html !== 'string') return null;
  const text = collapse(stripTags(html));
  const signed = (direction, value) => (direction === '下降' ? -1 : 1) * Number(value);
  const out = {};
  // The listing titles carry no spaces around the figure.
  const cpi = /(\d{4})年(\d{1,2})月份居民消费价格同比(上涨|下降)(\d+(?:\.\d+)?)%/.exec(text);
  const cpiFlat = /(\d{4})年(\d{1,2})月份居民消费价格同比持平/.exec(text);
  if (cpi) out.cpi = { year: Number(cpi[1]), month: Number(cpi[2]), yoy: signed(cpi[3], cpi[4]) };
  else if (cpiFlat) out.cpi = { year: Number(cpiFlat[1]), month: Number(cpiFlat[2]), yoy: 0 };
  const ppi = /(\d{4})年(\d{1,2})月份工业生产者出厂价格同比(上涨|下降)(\d+(?:\.\d+)?)%/.exec(text);
  const ppiFlat = /(\d{4})年(\d{1,2})月份工业生产者出厂价格同比持平/.exec(text);
  if (ppi) out.ppi = { year: Number(ppi[1]), month: Number(ppi[2]), yoy: signed(ppi[3], ppi[4]) };
  else if (ppiFlat) out.ppi = { year: Number(ppiFlat[1]), month: Number(ppiFlat[2]), yoy: 0 };
  const pmi = /href="([^"]+)"[^>]*>\s*(\d{4})年(\d{1,2})月中国采购经理指数运行情况/.exec(html);
  if (pmi) out.pmiLink = { href: pmi[1], year: Number(pmi[2]), month: Number(pmi[3]) };
  return Object.keys(out).length ? out : null;
}

function resolveNbsLink(href) {
  if (/^https?:\/\//.test(href)) return href;
  return 'https://www.stats.gov.cn/sj/zxfb/' + String(href).replace(/^\.?\//, '');
}

// The PMI release page reads "制造业采购经理指数（PMI）为 50.1%" and "非制造业商务活动指数为 50.2%".
function parseNbsPmi(html) {
  if (typeof html !== 'string') return null;
  // Whitespace is collapsed first, so each optional gap is at most one space and the match stays linear.
  const text = collapse(stripTags(html));
  const manufacturing = /(?<!非)制造业采购经理指数 ?[（(] ?PMI ?[）)] ?为 ?(\d+(?:\.\d+)?) ?%/.exec(text);
  const services = /非制造业商务活动指数为 ?(\d+(?:\.\d+)?) ?%/.exec(text);
  const pmi = manufacturing ? Number(manufacturing[1]) : Number.NaN;
  if (!(pmi >= 30 && pmi <= 70)) return null;
  const nonMfg = services ? Number(services[1]) : Number.NaN;
  return { pmi, nonMfg: nonMfg >= 30 && nonMfg <= 70 ? nonMfg : null };
}

const CN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function monthLabel(year, month) {
  return month >= 1 && month <= 12 ? CN_MONTHS[month - 1] + ' ' + year : String(year);
}
function signedPct(value, digits) {
  return (value >= 0 ? '+' : '') + value.toFixed(digits) + '%';
}
