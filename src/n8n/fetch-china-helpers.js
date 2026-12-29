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

// The yuan at 16:00 in Shanghai on each mainland session (W71): the close of Yahoo's half hour that opens at 15:30.
// 16:00 there is 08:00 UTC all year. A half hour that has not ended at `now` is left out.
function yuanAtFour(chart, now) {
  const closes = chart?.indicators?.quote?.[0]?.close || [];
  return (chart?.timestamp || [])
    .map((opened, i) => ({ time: opened + 1800, close: closes[i] }))
    .filter(price => price.time % 86400 === 8 * 3600 && price.time * 1000 <= now)
    .map(price => ({ ...price, date: new Date(price.time * 1000).toISOString().slice(0, 10) }))
    .filter(price => MP_SESSIONS.isSession('CN', price.date));
}

// The year-on-year change stated after `subject` in a title or sentence of the statistics bureau, spaces removed:
// "同比下降2.3%，降幅…" gives -2.3, "同比由上月下降0.9%转为上涨0.5%" gives 0.5 and "同比持平" gives 0.
// Null when it is told in words only ("同比降幅收窄").
function nbsYearOnYear(text, subject) {
  const start = text.indexOf(subject + '同比');
  if (start < 0) return null;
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
