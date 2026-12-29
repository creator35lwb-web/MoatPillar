import test from 'node:test';
import assert from 'node:assert/strict';
import {newsPresentation} from '../docs/dashboard-state.mjs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {groundTruth, pipeline, validAnalysis} from './helpers/n8n.mjs';

// W76. On 2026-12-28 Google News refused the China edition's request. The brief had no headlines, did not
// say so, and still credited Google News. Each case below runs the real fetch code against one kind of
// answer, then follows the outcome to the post and the dashboard.
const SOURCE = {US: 'MarketWatch', CN: 'Google News'};
const FETCH = {US: 'Fetch All Market Data', CN: 'Fetch All China Market Data'};
const NEWS_HOST = {US: 'www.marketwatch.com', CN: 'news.google.com'};
const LOGO = {US: 'MarketWatch.com - Top Stories', CN: 'Google News'};
const NOW = Date.parse('2026-09-10T12:05:00Z');

// Both publishers put their own name in the feed twice: as its title and on its logo.
const feed = (edition, items = '') => '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>' + LOGO[edition]
  + '</title><link>https://example.com</link><image><title>' + LOGO[edition] + '</title><url>https://example.com/logo.png</url></image>' + items + '</channel></rss>';
const item = (title, link = 'https://example.com/story') => '<item><title>' + title + '</title><link>' + link + '</link></item>';
const refuse = (message, code) => () => { throw Object.assign(new Error(message), {code}); };

const answers = edition => ({
  'refused (429)': [refuse('Request failed with status code 429', 'ERR_BAD_REQUEST'), 'failed'],
  'timed out': [refuse('timeout of 30000ms exceeded', 'ECONNABORTED'), 'failed'],
  'a web page instead of a feed': [() => '<!doctype html><html><head><title>Before you continue</title></head><body><svg><title>Consent options page</title></svg></body></html>', 'failed'],
  'an empty answer': [() => '', 'failed'],
  'a feed with no entries': [() => feed(edition), 'empty'],
  'entries without a usable title': [() => feed(edition, item('Short') + item('')), 'filtered'],
  'headlines': [() => feed(edition, item('Factory profits rise in November')), 'delivered'],
});

// Every other source is refused: these cases are about the news alone.
async function fetchedNews(edition, answer) {
  const {data} = await runFetchingNode(FETCH[edition], options => {
    if (new URL(options.url).hostname === NEWS_HOST[edition]) return answer();
    throw Object.assign(new Error('HTTP 503'), {code: 'UPSTREAM'});
  });
  return data;
}

// The rest of the brief loaded; only the news part comes from the fetch above.
function briefWith(edition, fetched, health = {status: 'OK', missing: [], suspect: []}) {
  const {headlinesList, headlinesLinks = [], newsFeedStatus} = fetched;
  const failed = fetched._health.failed.filter(failure => failure.source === 'RSS');
  return pipeline(edition, validAnalysis(edition), {data: {...groundTruth(edition), headlinesList, headlinesLinks, newsFeedStatus, _health: {...health, failed}}});
}
const contractErrors = (edition, payload) => validateDashboardData(payload, {edition, now: NOW}).errors;

const POST_NOTE = {
  failed: source => '⚠️ <b>NEWS UNAVAILABLE</b> - ' + source + ' could not be read for this brief, so it has no headlines.',
  empty: source => '📰 <b>NO HEADLINES</b> - ' + source + ' answered, but listed none.',
  filtered: source => '📰 <b>NO HEADLINES</b> - ' + source + ' answered, but none of its entries could be used.',
};

for (const edition of ['US', 'CN']) {
  const source = SOURCE[edition];
  for (const [name, [answer, status]] of Object.entries(answers(edition))) {
    test(`${edition}: ${name} reaches the post and the dashboard as "${status}"`, async () => {
      const fetched = await fetchedNews(edition, answer);
      assert.deepEqual(fetched.headlinesList, status === 'delivered' ? ['Factory profits rise in November'] : []);
      assert.equal(fetched.newsFeedStatus, status === 'failed' ? undefined : status, 'a failure is on record as a failed source instead');
      const {message, payload} = briefWith(edition, fetched);
      assert.deepEqual(payload.newsCoverage, {source, status});
      assert.deepEqual(contractErrors(edition, payload), []);
      // The source line and the notice agree: a source is credited only for something it supplied.
      const credited = status === 'delivered';
      assert.equal(payload.sources.includes(source), credited);
      assert.equal(message.slice(message.indexOf('📎')).includes(source), credited);
      assert.equal(payload.news.length, credited ? 1 : 0);
      for (const [kind, note] of Object.entries(POST_NOTE)) assert.equal(message.includes(note(source)), kind === status, kind + ' note');
      const shown = newsPresentation(payload);
      if (credited) { assert.equal(shown, null); return; }
      assert.equal(shown.status, status);
      assert.equal(shown.message.startsWith(source), true);
      // The market readings are still published.
      assert.match(message, /<b>MARKETS<\/b>/);
      assert.ok(payload.screener.length > 0);
    });
  }

  test(`${edition}: missing readings and missing news are two separate notices`, async () => {
    const [refused] = answers(edition)['refused (429)'];
    const both = briefWith(edition, await fetchedNews(edition, refused), {status: 'DEGRADED', missing: ['GDP', 'Unemployment'], suspect: []});
    assert.ok(both.message.includes('⚠️ <b>PARTIAL DATA</b> - some sources unavailable: GDP, Unemployment.\n\n' + POST_NOTE.failed(source)));
    assert.deepEqual(both.payload.health.missing, ['GDP', 'Unemployment'], 'the news is not counted among the readings');
    const [delivered] = answers(edition).headlines;
    const readingsOnly = briefWith(edition, await fetchedNews(edition, delivered), {status: 'DEGRADED', missing: ['GDP'], suspect: []});
    assert.ok(readingsOnly.message.includes('PARTIAL DATA') && !readingsOnly.message.includes('NEWS UNAVAILABLE'));
  });

  test(`${edition}: the source list names only sources that supplied a reading`, () => {
    const data = {...groundTruth(edition), headlinesList: [], headlinesLinks: [], newsFeedStatus: 'empty'};
    const {payload, message} = pipeline(edition, validAnalysis(edition), {data});
    // The fixture holds index levels, gold, GDP and a watchlist, and nothing else.
    assert.deepEqual(payload.sources, edition === 'US' ? ['FRED', 'Yahoo Finance'] : ['Yahoo Finance', 'China Securities Index Co.', 'World Bank']);
    assert.ok(message.includes('📎 <i>' + (edition === 'US' ? 'FRED · Yahoo Finance' : 'Yahoo Finance · CSI · World Bank') + '</i>'));
  });

  test(`${edition}: the digest shortened to fit Telegram keeps the news notice`, async () => {
    const fetched = await fetchedNews(edition, answers(edition)['timed out'][0]);
    const stockDetails = Array.from({length: 160}, (_, i) => ({name: 'Company ' + i, symbol: 'C' + i, price: '$100', change: '+0.50%'}));
    const {message} = pipeline(edition, validAnalysis(edition), {data: {...groundTruth(edition), stockDetails, headlinesList: [], headlinesLinks: [], _health: {status: 'OK', missing: [], suspect: [], failed: fetched._health.failed}}});
    assert.match(message, /Digest shortened to fit Telegram/);
    assert.ok(message.includes(POST_NOTE.failed(source)));
    assert.ok(message.length <= 4096);
  });

  test(`${edition}: a watchlist alone still credits its source`, () => {
    const data = {_health: {status: 'DEGRADED', missing: ['GDP'], suspect: []}, stockDetails: [{name: 'Acme', symbol: 'ACME', price: '$100', change: '+0.50%'}], newsFeedStatus: 'empty'};
    assert.ok(pipeline(edition, validAnalysis(edition), {data}).message.includes('📎 <i>Yahoo Finance</i>'));
  });

  test(`${edition}: a brief that never recorded the outcome says so, and claims neither a failure nor a quiet day`, () => {
    const {payload, message} = pipeline(edition, validAnalysis(edition), {data: {...groundTruth(edition), headlinesList: [], headlinesLinks: []}});
    assert.deepEqual(payload.newsCoverage, {source, status: 'unknown'});
    assert.ok(message.includes('📰 <b>NO HEADLINES</b> - the reason was not recorded.'));
    assert.deepEqual(contractErrors(edition, payload), []);
  });

  test(`${edition}: when nothing loaded at all, the outage notice stands alone`, () => {
    const {message} = pipeline(edition, validAnalysis(edition), {data: {_health: {status: 'OUTAGE', failed: [{source: 'ALL', code: 'NO_DATA', msg: ''}], missing: ['ALL']}}});
    assert.match(message, /DATA OUTAGE/);
    assert.doesNotMatch(message, /NO HEADLINES|NEWS UNAVAILABLE/);
    assert.match(message, /📎 <i>No usable data for this brief\.<\/i>/);
  });

  // The independent review of 2026-12-29 (W79) found a notice saying "MarketWatch answered" above a source line saying
  // "No source answered this run". Every other source is refused here, so the fetch itself reports the outage.
  for (const [name, [answer, status]] of Object.entries(answers(edition))) {
    test(`${edition}: with no market reading at all, ${name} leaves the notice and the source line in agreement`, async () => {
      const fetched = await fetchedNews(edition, answer);
      assert.equal(fetched._health.status, 'OUTAGE');
      const {message, payload} = pipeline(edition, validAnalysis(edition), {data: fetched});
      assert.equal(payload, null, 'nothing to publish, so the dashboard keeps the edition before');
      assert.match(message, /DATA OUTAGE/);
      for (const [kind, note] of Object.entries(POST_NOTE)) assert.equal(message.includes(note(source)), kind === status, kind + ' note');
      assert.ok(message.includes('📎 <i>' + (status === 'delivered' ? source : 'No usable data for this brief.') + '</i>'));
      assert.doesNotMatch(message, /No source answered/);
    });
  }
}

test('China: the source of the CPI figure decides who is credited for it', () => {
  const sources = cpiSource => pipeline('CN', validAnalysis('CN'),
    {data: {...groundTruth('CN'), gdpValue: 'N/A', cpiValue: '+0.9%', cpiSource}}).payload.sources;
  const bureau = 'National Bureau of Statistics of China (www.stats.gov.cn)';
  assert.ok(sources('NBS').includes(bureau) && !sources('NBS').includes('World Bank'));
  assert.ok(sources('World Bank').includes('World Bank') && !sources('World Bank').includes(bureau));
});

test('US: the backup source of CAPE is credited in place of multpl.com', () => {
  const sources = pipeline('US', validAnalysis('US'), {data: {...groundTruth('US'), shillerPE: '42.4', shillerSource: 'Robert Shiller (shillerdata.com)'}}).payload.sources;
  assert.equal(sources.at(-1), 'Robert Shiller (shillerdata.com)');
});

test('the data contract refuses a source list that contradicts the news outcome', async () => {
  const {payload} = briefWith('CN', await fetchedNews('CN', answers('CN')['refused (429)'][0]));
  const errorsAfter = change => { const copy = structuredClone(payload); change(copy); return contractErrors('CN', copy).join(' '); };
  assert.match(errorsAfter(copy => copy.sources.push('Google News')), /sources/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.status = 'delivered'; }), /newsCoverage/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.status = 'quiet'; }), /newsCoverage\.status/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.code = '429'; }), /newsCoverage\.code/);
  // Briefs published before this field existed stay valid.
  assert.equal(errorsAfter(copy => { delete copy.newsCoverage; }), '');
});

test('the dashboard explains an empty list in earlier briefs without guessing', () => {
  assert.deepEqual(newsPresentation({edition: 'CN', news: []}),
    {status: 'unknown', message: 'This brief has no headlines. It does not record whether its news source answered.'});
  assert.equal(newsPresentation({edition: 'CN', news: [{title: 'A headline', url: null, factKey: 'headline_1'}]}), null);
});
