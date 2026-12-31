// Readers for the China publishers (W32, W80): the Ministry of Finance, the European Central Bank, the World Bank and the
// National Bureau of Statistics. Each takes the text of an answer and gives a figure with its day or period, or throws
// what is wrong with it. No key.

// The 10-year yield of China's government bonds, from the ministry's own table. It comes out at 17:30 in Beijing, so an
// afternoon brief has the one of the working day before. China's long holidays can last nine days.
const BOND_URL = 'https://yield.chinabond.com.cn/cbweb-czb-web/czb/historyQuery';
async function bondYield(text, now) {
  const day = daysAgo => new Date(now - daysAgo * DAY_MS).toISOString().slice(0, 10);
  const { heList } = JSON.parse(await text(BOND_URL + '?startDate=' + day(15) + '&endDate=' + day(0) + '&gjqx=10&locale=cn_ZH&qxmc=1'));
  const days = (heList ?? []).map(({ workTime, tenYear }) => ({ at: workTime, value: decimal(tenYear) })).filter(({ value }) => value > 0 && value < 25);
  const [{ at, value }] = newest(days, now, 14);
  return { at, value };
}

// Yuan per US dollar, calculated from the European Central Bank's daily reference rates (W71): yuan per euro divided by
// dollars per euro, on the days that carry both. The bank asks to be named, and that a calculation be called one. It
// rounds each rate to four decimals, so the level is right to about 0.0004 yuan and the change to about 0.01%: with two
// decimals the direction would have been uncertain on 6 of the 62 days before 2026-12-29, with one decimal on none.
// The bank skips its own holidays, so the two days can lie apart: the brief names both.
const ECB_RATES_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
function yuanDays(xml) {
  return xml.split('<Cube time="').slice(1).map(part => {
    const rate = currency => decimal(part.split('currency="' + currency + '" rate="')[1]?.split('"')[0]);
    return { at: part.slice(0, 10), value: Number((rate('CNY') / rate('USD')).toFixed(6)) };
  }).filter(({ value }) => value > 1 && value < 100);
}
function yuanRate(xml, now) {
  const [latest, before] = newest(yuanDays(xml), now, 7);
  return withBefore(latest, before && daysBetween(before.at, latest.at) <= 7 ? before : undefined);
}

// The newest year that has a value: the World Bank lists a year before it knows its figure.
const WORLD_BANK_URL = 'https://api.worldbank.org/v2/country/CHN/indicator/', WORLD_BANK_ROWS = '?format=json&per_page=5';
function yearlyFigure(answer) {
  const rows = (JSON.parse(answer)?.[1] ?? []).filter(({ date, value }) => /^\d{4}$/.test(date) && typeof value === 'number');
  const [{ date, value } = {}] = rows.sort((a, b) => b.date.localeCompare(a.date));
  return { at: date, value: usable(value, -50, 60) };
}

const NBS_URL = 'https://www.stats.gov.cn/sj/zxfb/';
// Whether the month that a release's page names last before `index` is the one in its title. A right title proves nothing
// about the words below it (W90). The bureau puts the month right before each figure: "12 月份，制造业采购经理指数…".
function namesMonth(words, index, at) {
  const [, year = at.slice(0, 4), month] = [...words.slice(0, index).matchAll(/(?:(\d{4}) ?年 ?)?(\d{1,2}) ?月/g)].at(-1) ?? [];
  return year + '-' + twoDigits(month) === at;
}
// The year-on-year change stated after `subject` in a title or sentence of the statistics bureau, spaces removed:
// "同比下降2.3%，降幅…" gives -2.3, "同比由上月下降0.9%转为上涨0.5%" gives 0.5 and "同比持平" gives 0.
// Null when it is told in words only ("同比降幅收窄"), or on the page of the release about `at` for another month.
function nbsYearOnYear(text, subject, at) {
  const start = text.indexOf(subject + '同比');
  if (start < 0 || (at && !namesMonth(text, start, at))) return null;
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

function resolveNbsLink(href) {
  if (/^https?:\/\//.test(href)) return href;
  return NBS_URL + String(href).replace(/^\.?\//, '');
}

// The newest CPI, PPI and PMI release among them: its link, its month, and the year-on-year figure when the title
// states it ("2026年9月份居民消费价格同比上涨0.9%").
const NBS_SUBJECTS = { cpi: '居民消费价格', ppi: '工业生产者出厂价格' };
const NBS_TITLES = { cpi: '月份' + NBS_SUBJECTS.cpi, ppi: '月份' + NBS_SUBJECTS.ppi, pmi: '月中国采购经理指数运行情况' };
function newestNbsFigures(releases) {
  const found = {};
  for (const { url, title } of releases) {
    const [, year, month, rest] = /^(\d{4})年(1[0-2]|[1-9])(月.*)/.exec(title) || [];
    const kind = rest && Object.keys(NBS_TITLES).find(key => rest.startsWith(NBS_TITLES[key]));
    if (kind && !found[kind]) found[kind] = { url, at: year + '-' + twoDigits(month), yoy: nbsYearOnYear(rest, NBS_SUBJECTS[kind]) };
  }
  return found;
}
// The listing holds 15 releases a page, and newer ones push these three on to the second (W62): the brief lost a figure
// this way on 7 of 27 days to 2026-12-29. So older pages are read, up to the fourth, until all three are found. Over
// the year to that day the second page was always enough. `listing` keeps every release read, for the brief's list. One
// that is dated after today gives no figure, just as the brief's list does not name it yet.
async function readNbsList({ text, fail, hasTime, now }) {
  const nbs = {}, listing = [], today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  try {
    for (const page of ['', 'index_1.html', 'index_2.html', 'index_3.html']) {
      if (!hasTime() || (nbs.cpi && nbs.ppi && nbs.pmi)) break;
      const releases = nbsReleases(await text(NBS_URL + page));
      listing.push(...releases);
      Object.assign(nbs, { ...newestNbsFigures(releases.filter(({ date }) => !date || date <= today)), ...nbs });   // the newer page's release stands
    }
  } catch (e) { fail('Statistics bureau, list of releases', e); }
  return { nbs, listing };
}

// A release's own page, on the bureau's website only.
async function nbsPage(release, text) {
  if (!release) throw new Error('no such release in the list');
  if (!/^https?:\/\/www\.stats\.gov\.cn\//.test(release.url)) throw new Error('its link leads away from the bureau');
  return text(release.url);
}
// From November 2025 to April 2026 the PPI titles told the change in words ("同比降幅收窄"); the figure was on the
// release's own page, in its first sentence.
async function nbsChange(kind, release, text) {
  const { at, yoy } = release ?? {};
  const stated = yoy ?? nbsYearOnYear(stripTags(await nbsPage(release, text)).replaceAll(/\s+/g, ''), '全国' + NBS_SUBJECTS[kind], at);
  return { at, value: usable(stated, -15, 15), page: release.url };
}
// The PMI release page reads "12 月份，制造业采购经理指数（PMI）为 50.1%" and "12 月份，非制造业商务活动指数为 50.2%".
async function nbsSurvey(release, text) {
  // Whitespace is collapsed first, so each optional gap is at most one space and the match stays linear.
  const words = stripTags(await nbsPage(release, text)).replaceAll(/\s+/g, ' '), ofMonth = found => (found && namesMonth(words, found.index, release.at) ? found[1] : undefined);
  const factories = ofMonth(/(?<!非)制造业采购经理指数 ?[（(] ?PMI ?[）)] ?为 ?(\d+(?:\.\d+)?) ?%/.exec(words));
  const others = ofMonth(/非制造业商务活动指数为 ?(\d+(?:\.\d+)?) ?%/.exec(words));
  const survey = { at: release.at, value: usable(factories, 30, 70), page: release.url };
  return decimal(others) >= 30 && decimal(others) <= 70 ? { ...survey, nonMfg: Number(others) } : survey;
}
