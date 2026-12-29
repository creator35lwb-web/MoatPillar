import {runFetchingNode} from './fetch-node.mjs';
import {groundTruth, pipeline, validAnalysis} from './n8n.mjs';

// The official publishers as the fetch finds them (W77), written by hand in each publisher's own format.
const FEEDS = {BEA: 'https://apps.bea.gov/rss/rss.xml', 'Census Bureau': 'https://www.census.gov/economic-indicators/indicator.xml',
  'Federal Reserve': 'https://www.federalreserve.gov/feeds/press_monetary.xml'};
const LISTING = 'https://www.stats.gov.cn/sj/zxfb/';

export const feed = (...items) => '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Releases</title>' + items.join('') + '</channel></rss>';
export const item = ({title, text = '', at, link = 'https://example.gov/release'}) =>
  `<item name="x"><title>${title}</title><link>${link}</link><description><![CDATA[${text}]]></description><pubDate>${at}</pubDate></item>`;
// One page of the statistics bureau's list, newest first: [day, title, id].
export const listing = (...releases) => '<ul class="nav"><li><a href="/">首页</a></li></ul><ul>' + releases.map(([day, title, id = 't' + day.replaceAll('-', '') + '_1']) =>
  `<li>\n<a class="fl pc_1600" href="./${day.slice(0, 7).replace('-', '')}/${id}.html" title='${title}'>${title}</a>\n<span>\n${day}\n</span></li>`).join('') + '</ul>';

export const refused = Object.assign(new Error('Request failed with status code 429'), {code: 'ERR_BAD_REQUEST'});
const upstream = () => Object.assign(new Error('HTTP 503'), {code: 'UPSTREAM'});
const answer = value => {
  if (value instanceof Error) throw value;
  return value;
};
const published = previous => answer(previous instanceof Error ? previous : JSON.stringify(previous));

// The US fetch with the given feeds. A publisher not named here has an empty feed, and every other source is refused,
// except the two monthly series through which the labour department's releases are noticed.
export function us({feeds = {}, pages = {}, previous = {}, cpi = '2026-10', jobs = '2026-10', updated = {}, now, edit}) {
  return runFetchingNode('Fetch All Market Data', ({url}) => {
    if (url.endsWith('/data/latest-us.json')) return published(previous);
    const publisher = Object.keys(FEEDS).find(name => FEEDS[name] === url);
    if (publisher) return answer(feeds[publisher] ?? feed());
    if (Object.hasOwn(pages, url)) return answer(pages[url]);
    const series = /\/fred\/series\?series_id=(\w+)&/.exec(url)?.[1];
    if (series && updated[series]) return {seriess: [{id: series, last_updated: updated[series]}]};
    if (url.includes('observations?series_id=CPIAUCSL&') && cpi) {
      return {observations: [{date: cpi + '-01', value: '110'}, {date: (Number(cpi.slice(0, 4)) - 1) + cpi.slice(4) + '-01', value: '100'}]};
    }
    if (url.includes('observations?series_id=UNRATE&') && jobs) return {observations: [{date: jobs + '-01', value: '4.0'}]};
    throw upstream();
  }, undefined, Date.parse(now), edit);
}

// The China fetch on the given list pages; a release page answers with the text given for its id.
export function china({pages = [], releases = {}, previous = {}, now, edit}) {
  return runFetchingNode('Fetch All China Market Data', ({url}) => {
    if (url.endsWith('/data/latest-cn.json')) return published(previous);
    if (url.startsWith(LISTING + '20')) return answer(releases[/([^/]+)\.html$/.exec(url)[1]] ?? '<p>页面维护中</p>');
    if (url.startsWith(LISTING)) return answer(pages[url === LISTING ? 0 : Number(/index_(\d+)/.exec(url)[1])] ?? listing());
    throw upstream();
  }, undefined, Date.parse(now), edit);
}

// The rest of the brief loaded; only the releases come from the fetch.
const RELEASE_FIELDS = ['headlinesList', 'headlinesLinks', 'headlinesCount', 'releases', 'releasesAlso', 'releasesRead'];
export function briefWith(edition, fetched, {health = {status: 'OK', missing: [], suspect: []}, analysis = validAnalysis(edition), data = {}} = {}) {
  const releases = Object.fromEntries(RELEASE_FIELDS.map(key => [key, fetched[key]]));
  const failed = fetched._health.failed.filter(({source}) => source === 'Official releases');
  return pipeline(edition, analysis, {data: {...groundTruth(edition), ...data, ...releases, _health: {...health, failed}}});
}
