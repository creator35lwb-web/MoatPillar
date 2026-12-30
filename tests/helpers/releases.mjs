import {runFetchingNode} from './fetch-node.mjs';
import {groundTruth, pipeline, validAnalysis} from './n8n.mjs';
import {yahooChart} from './sessions.mjs';

// The official publishers as the fetch finds them (W77), written by hand in each publisher's own format.
const FEEDS = {BEA: 'https://apps.bea.gov/rss/rss.xml', 'Census Bureau': 'https://www.census.gov/economic-indicators/indicator.xml',
  'Federal Reserve': 'https://www.federalreserve.gov/feeds/press_monetary.xml'};
const LISTING = 'https://www.stats.gov.cn/sj/zxfb/';
// The two addresses of the last published brief.
const COMMITTED = 'https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/', SERVED = 'https://creator35lwb-web.github.io/MoatPillar/data/';

export const feed = (...items) => '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Releases</title>' + items.join('') + '</channel></rss>';
export const item = ({title, text = '', at, link = 'https://www.census.gov/release'}) =>
  `<item name="x"><title>${title}</title><link>${link}</link><description><![CDATA[${text}]]></description><pubDate>${at}</pubDate></item>`;
// Every feed reaches back for weeks. On a quiet day it lists only releases that earlier briefs have had.
const LONG_AGO = 'Fri, 01 May 2026 08:30:00 EDT';
const OLDER = {BEA: item({title: 'Personal Income and Outlays, March 2026', at: LONG_AGO, link: 'https://www.bea.gov/news/2026/personal-income-march-2026'}),
  'Census Bureau': item({title: 'New Home Sales', at: LONG_AGO, text: '<p><br>March 2026: 1.0% Change<br></p>'}),
  'Federal Reserve': item({title: 'Federal Reserve issues FOMC statement', at: LONG_AGO, link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20260501a.htm'})};

// One page of the statistics bureau's list, newest first: [day, title, id]. A row without a day has an empty one.
export const listing = (...releases) => '<ul class="nav"><li><a href="/">首页</a></li></ul><ul>' + releases.map(([day, title, id = 't' + day.replaceAll('-', '') + '_1']) =>
  `<li>\n<a class="fl pc_1600" href="./${day.slice(0, 7).replace('-', '')}/${id}.html" title='${title}'>${title}</a>\n<span>\n${day}\n</span></li>`).join('') + '</ul>';
const LISTED_BEFORE = ['2026-05-18', '2026年1—4月份社会消费品零售总额增长1.9%'];
// A release's own page: its time stands in the head, as in "2026/12/27 09:30".
export const releasePage = (time, ...sentences) => '<html><head><meta name="PubDate" content="' + time + '"></head><body><p>' + sentences.join('</p><p>') + '</p></body></html>';

export const refused = Object.assign(new Error('Request failed with status code 429'), {code: 'ERR_BAD_REQUEST'});
const upstream = () => Object.assign(new Error('HTTP 503'), {code: 'UPSTREAM'});
const answer = value => {
  if (value instanceof Error) throw value;
  return value;
};
// The last published brief: `previous` at both addresses, or `served` at the second one.
function published(url, file, previous, served = previous) {
  if (url === COMMITTED + file) return answer(previous instanceof Error ? previous : JSON.stringify(previous));
  return url === SERVED + file ? answer(served instanceof Error ? served : JSON.stringify(served)) : undefined;
}
// The brief after a run reads what that run published.
export const follow = (run, generatedAt) => ({generatedAt, officialReleases: run.data.officialReleases});

// When FRED last updated the labour department's October figures.
const OCTOBER = {CPIAUCSL: '2026-11-13 07:40:01-06', CPIAUCNS: '2026-11-13 07:40:01-06', UNRATE: '2026-11-06 07:50:09-06'};
// The US fetch. `feeds` names the new releases of a publisher, or its whole answer; the publishers not named have only
// older ones. Every other source is refused, except the two monthly series through which the labour department's
// releases are noticed, and the S&P 500's quote when `closed` gives its time.
export function us({feeds = {}, pages = {}, previous = {}, served, cpi = '2026-10', jobs = '2026-10', updated = OCTOBER, closed, now, edit}) {
  return runFetchingNode('Fetch All Market Data', ({url}) => {
    const brief = published(url, 'latest-us.json', previous, served);
    if (brief !== undefined) return brief;
    const publisher = Object.keys(FEEDS).find(name => FEEDS[name] === url);
    if (publisher) return answer(Array.isArray(feeds[publisher] ?? []) ? feed(...(feeds[publisher] ?? []), OLDER[publisher]) : feeds[publisher]);
    if (Object.hasOwn(pages, url)) return answer(pages[url]);
    if (closed && url.includes('%5EGSPC')) return yahooChart({exchange: 'US', bars: [], price: 7000, marketTime: Date.parse(closed) / 1000});
    const series = /\/fred\/series\?series_id=(\w+)&/.exec(url)?.[1];
    if (series && updated[series]) return {seriess: [{id: series, last_updated: updated[series]}]};
    if (url.includes('observations?series_id=CPI') && cpi) {
      return {observations: [{date: cpi + '-01', value: '110'}, {date: (Number(cpi.slice(0, 4)) - 1) + cpi.slice(4) + '-01', value: '100'}]};
    }
    if (url.includes('observations?series_id=UNRATE&') && jobs) return {observations: [{date: jobs + '-01', value: '4.0'}]};
    throw upstream();
  }, undefined, Date.parse(now), edit);
}

// The China fetch on a list with the given new releases, or on whole list `pages`. A release's page answers with what
// `releases` holds for its id, or with one of a list at each request, and is refused otherwise; `closed` gives the time
// of the CSI 300's quote.
export function china({rows = [], pages = [listing(...rows, LISTED_BEFORE)], releases = {}, previous = {}, served, closed, now, edit}) {
  const turns = Object.fromEntries(Object.entries(releases).map(([id, page]) => [id, [page].flat()]));
  const pageOf = id => (turns[id]?.length > 1 ? turns[id].shift() : turns[id]?.[0]) ?? upstream();
  return runFetchingNode('Fetch All China Market Data', ({url}) => {
    const brief = published(url, 'latest-cn.json', previous, served);
    if (brief !== undefined) return brief;
    if (url.startsWith(LISTING + '20')) return answer(pageOf(/([^/]+)\.html$/.exec(url)[1]));
    if (url.startsWith(LISTING)) return answer(pages[url === LISTING ? 0 : Number(/index_(\d+)/.exec(url)[1])] ?? listing());
    if (closed && url.includes('000300.SS')) return yahooChart({exchange: 'CN', bars: [], price: 4000, marketTime: Date.parse(closed) / 1000});
    throw upstream();
  }, undefined, Date.parse(now), edit);
}

// The rest of the brief loaded; only the releases, and the constants in place of headlines, come from the fetch.
export function briefWith(edition, fetched, {health = {status: 'OK', missing: [], suspect: []}, analysis = validAnalysis(edition), data = {}, state = {}} = {}) {
  const releases = Object.fromEntries(['headlines', 'headlinesList', 'headlinesLinks', 'headlinesCount', 'officialReleases'].map(key => [key, fetched[key]]));
  return pipeline(edition, analysis, {data: {...groundTruth(edition), ...data, ...releases, _health: health}, state});
}
