// Parsers for China's official sources (W32): China Securities Index Co., ChinaBond and the National
// Bureau of Statistics. Each returns null when the page does not carry what it should, so the caller
// records a failure and the field stays N/A. No key.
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

// Whether the month that a release's page names last before `index` is the one in its title. A right title proves nothing
// about the words below it (W90). The bureau puts the month right before each figure: "12 月份，制造业采购经理指数…".
function namesMonth(words, index, { year, month }) {
  const [, stated = year, named] = [...words.slice(0, index).matchAll(/(?:(\d{4}) ?年 ?)?(\d{1,2}) ?月/g)].at(-1) ?? [];
  return Number(stated) === year && Number(named) === month;
}

// The year-on-year change stated after `subject` in a title or sentence of the statistics bureau, spaces removed:
// "同比下降2.3%，降幅…" gives -2.3, "同比由上月下降0.9%转为上涨0.5%" gives 0.5 and "同比持平" gives 0.
// Null when it is told in words only ("同比降幅收窄"), or on the page of `release` for another month.
function nbsYearOnYear(text, subject, release) {
  const start = text.indexOf(subject + '同比');
  if (start < 0 || (release && !namesMonth(text, start, release))) return null;
  const clause = text.slice(start + subject.length + 2).split(/[，,；;。]|环比/)[0].split('转为').at(-1);
  if (clause.startsWith('持平')) return 0;
  const [, direction, value] = /^(上涨|下降)(\d+(?:\.\d+)?)%/.exec(clause) || [];
  if (value === undefined) return null;
  return direction === '下降' ? -Number(value) : Number(value);
}

// One page of the NBS listing (stats.gov.cn/sj/zxfb/), newest first: each release's link, title and day. The page
// repeats the link for three screen widths; the title attribute is always whole.
function nbsReleases(html) {
  return String(html ?? '').split('<li').slice(1).map(entry => ({
    url: resolveNbsLink(/href="([^"]+)"/.exec(entry)?.[1] ?? ''),
    title: (/title=['"]([^'"]*)/.exec(entry)?.[1] ?? '').replaceAll(/\s+/g, ''),
    date: /<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/.exec(entry)?.[1],
  })).filter(release => release.title);
}

// The newest CPI, PPI and PMI release among them: its link, its month, and the year-on-year figure when the title
// states it ("2026年9月份居民消费价格同比上涨0.9%").
const NBS_SUBJECTS = { cpi: '居民消费价格', ppi: '工业生产者出厂价格' };
const NBS_TITLES = { cpi: '月份' + NBS_SUBJECTS.cpi, ppi: '月份' + NBS_SUBJECTS.ppi, pmi: '月中国采购经理指数运行情况' };
function newestNbsFigures(releases) {
  const found = {};
  for (const { url, title } of releases) {
    const [, year, month, rest] = /^(\d{4})年(\d{1,2})(月.*)/.exec(title) || [];
    const kind = rest && Object.keys(NBS_TITLES).find(key => rest.startsWith(NBS_TITLES[key]));
    if (kind && !found[kind]) found[kind] = { url, year: Number(year), month: Number(month), yoy: nbsYearOnYear(rest, NBS_SUBJECTS[kind]) };
  }
  return found;
}

function resolveNbsLink(href) {
  if (/^https?:\/\//.test(href)) return href;
  return 'https://www.stats.gov.cn/sj/zxfb/' + String(href).replace(/^\.?\//, '');
}

// The PMI release page reads "12 月份，制造业采购经理指数（PMI）为 50.1%" and "12 月份，非制造业商务活动指数为 50.2%".
// Of a `release`, only what is about its month counts.
function parseNbsPmi(html, release) {
  if (typeof html !== 'string') return null;
  // Whitespace is collapsed first, so each optional gap is at most one space and the match stays linear.
  const text = collapse(stripTags(html));
  const ofMonth = found => (found && release && !namesMonth(text, found.index, release) ? null : found);
  const manufacturing = ofMonth(/(?<!非)制造业采购经理指数 ?[（(] ?PMI ?[）)] ?为 ?(\d+(?:\.\d+)?) ?%/.exec(text));
  const services = ofMonth(/非制造业商务活动指数为 ?(\d+(?:\.\d+)?) ?%/.exec(text));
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
