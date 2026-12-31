import {runFetch} from './fetch-node.mjs';
import {writeBrief} from './n8n.mjs';
import {SERVED, beaCard, feed, inWords, item, laborSeries, listing, ownPageAmong, publishers, refused} from './publishers.mjs';

export {beaOwnPage, feed, item, laborSeries, listing, refused, releasePage} from './publishers.mjs';

// The publishers around a list of releases (W77): nothing is new unless a test gives it.
// Every feed reaches back for weeks, and each page of the BEA shows the newest release of its kind. On a quiet day
// these are ones that earlier briefs have had.
const LONG_AGO = 'Fri, 01 May 2026 08:30:00 EDT';
export const OLDER = {
  gdp: {title: 'GDP (Third Estimate), 4th Quarter and Year 2025', released: 'March 27, 2026', path: '/news/2026/gdp-third-estimate-4th-quarter-and-year-2025', text: 'Real GDP increased.', tiles: [['Q4 2025 (3rd)', '+1.1%']]},
  income: {title: 'Personal Income and Outlays, March 2026', released: 'April 30, 2026', path: '/news/2026/personal-income-march-2026', text: 'Personal income increased.'},
  census: item({title: 'New Home Sales', at: LONG_AGO, text: '<p><br>March 2026: 1.0% Change<br></p>'}),
  fed: item({title: 'Federal Reserve issues FOMC statement', at: LONG_AGO, link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20260501a.htm'}),
};
const LISTED_BEFORE = ['2026-05-18', '2026年1—4月份社会消费品零售总额增长1.9%'];
// Our calendar's entries for the labour department's releases of a month.
export const planned = (month, time, series = ['cpi', 'empsit']) => ({events: series.map(name => ({id: 'us-' + name + '-' + month, utc: time}))});

// The brief after a run reads what that run published.
export const follow = (run, generatedAt) => ({generatedAt, officialReleases: run.data.officialReleases});
const twice = (previous, served) => url => (url.startsWith(SERVED) ? served : previous);

// The US fetch. `fed` and `census` name the new entries of a feed, or its whole answer; `gdp` and `income` are the cards
// of the BEA's pages, or their whole answers. A release's own page answers too, unless `pages` has another answer for its
// address. `cpi` and `jobs` name the newest month of the labour department's figures; `cpi` can be its whole answer.
// `fedRange` is the Federal Reserve's page on its target range.
export function us({fed = [], census = [], gdp, income, pages = {}, statement = refused, fedRange, cpi = '2026-10', jobs = '2026-10', calendar = {events: []}, previous = {}, served = previous, now, edit}) {
  const listed = (news, older) => (Array.isArray(news) ? feed(...news, older) : news), card = page => (page?.title ? beaCard(page) : page);
  const older = name => ({...OLDER[name], next: inWords(Date.parse(now) + 10 * 86400000)}), cards = {gdp: gdp ?? older('gdp'), income: income ?? older('income')};
  const own = url => (Object.hasOwn(pages, url) ? pages[url] : ownPageAmong(Object.values(cards))(url));
  const yearBefore = month => (Number(month.slice(0, 4)) - 1) + month.slice(4);
  const consumer = month => (month?.length > 7 ? month : month && laborSeries('CUUR0000SA0', {[month]: 110, [yearBefore(month)]: 100})) || refused;
  return runFetch('US', publishers('US', Date.parse(now), {fed: listed(fed, OLDER.fed), census: listed(census, OLDER.census), gdp: card(cards.gdp), income: card(cards.income), own, statement, calendar, ...(fedRange ? {fedRange} : {}),
    cpi: consumer(cpi), unemployment: jobs ? laborSeries('LNS14000000', {[jobs]: 4}) : refused,
    lastUs: twice(previous, served)}), Date.parse(now), edit);
}

// The China fetch on a list with the given new releases, or on whole list `pages`. A release's page answers with what
// `releases` holds for its id, or with one of a list at each request, and is refused otherwise.
export function china({rows = [], pages = [listing(...rows, LISTED_BEFORE)], releases = {}, calendar = {events: []}, previous = {}, served = previous, now, edit}) {
  const turns = Object.fromEntries(Object.entries(releases).map(([id, page]) => [id, [page].flat()]));
  const answers = Object.fromEntries(Object.keys(turns).map(id => [id, () => (turns[id].length > 1 ? turns[id].shift() : turns[id][0])]));
  return runFetch('CN', publishers('CN', Date.parse(now), {list: pages, pages: answers, calendar, lastCn: twice(previous, served)}), Date.parse(now), edit);
}

// The brief that a run writes.
export const briefOf = (edition, {data}, options) => writeBrief(edition, data, options);
