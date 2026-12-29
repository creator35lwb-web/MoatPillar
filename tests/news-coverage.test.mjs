import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {additionalEvidence, newsPresentation, verificationPresentation} from '../docs/dashboard-state.mjs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {briefWith, china, feed, item, listing, refused, us} from './helpers/releases.mjs';
import {groundTruth, pipeline, runNode, validAnalysis} from './helpers/n8n.mjs';

// W76 and W77. On 2026-12-28 Google News refused the China edition's request: the brief had no headlines, did not say
// so, and still credited Google News. Since W77 the news is the official releases since the last brief. Each case
// below runs the real fetch code, then follows the outcome to the post and the dashboard.
const NOW = Date.parse('2026-09-10T12:05:00Z');
const RUN = '2026-09-10T12:00:00.000Z', LAST = {generatedAt: '2026-09-09T12:00:00.000Z', economic: [{factKey: 'cpiValue', period: 'Aug 2026'}, {factKey: 'unemploymentValue', period: 'Aug 2026'}]};
const INCOME = item({title: 'Personal Income and Outlays, August 2026', at: 'Wed, 09 Sep 2026 08:30:00 EDT', link: 'https://www.bea.gov/income',
  text: '<p>Personal income increased $1.0 billion (0.1 percent at a monthly rate) in August, according to estimates released today by the U.S. Bureau of Economic Analysis.</p>'});
const OUTPUT = ['2026-09-10', '2026年8月份规模以上工业增加值增长5.2%'];

const fetchUs = request => us({cpi: '2026-08', jobs: '2026-08', previous: LAST, now: RUN, ...request});
const allRefused = {BEA: refused, 'Census Bureau': refused, 'Federal Reserve': refused};
const CASES = {
  US: {
    delivered: () => fetchUs({feeds: {BEA: feed(INCOME)}}),
    quiet: () => fetchUs({}),
    partial: () => fetchUs({feeds: {BEA: refused, 'Census Bureau': '<!doctype html><title>Before you continue</title>'}}),
    failed: () => fetchUs({feeds: allRefused, cpi: null}),
  },
  CN: {
    delivered: () => china({pages: [listing(OUTPUT)], previous: LAST, now: RUN}),
    quiet: () => china({pages: [listing(['2026-09-10', '2026年8月下旬流通领域重要生产资料市场价格变动情况'])], previous: LAST, now: RUN}),
    failed: () => china({pages: [refused], previous: LAST, now: RUN}),
  },
};
const SECTION = '📢 <b>OFFICIAL RELEASES</b> · <i>since the last brief</i>\n';
const UNAVAILABLE = '⚠️ <b>NEWS UNAVAILABLE</b> - the official publishers could not be read for this brief, so it lists no releases.';
const POST = {
  US: {
    delivered: SECTION + '• Personal income increased $1.0 billion (0.1 percent at a monthly rate) in August. <a href="https://www.bea.gov/income">BEA, Sep 9</a>\n\n',
    quiet: SECTION + '<i>No main release from the Federal Reserve, BLS, BEA or the Census Bureau.</i>\n\n',
    partial: SECTION + '<i>None found.</i>\n<i>Not read for this brief: BEA, Census Bureau.</i>\n\n',
    failed: UNAVAILABLE,
  },
  CN: {
    delivered: SECTION + '• Industrial output rose 5.2% from a year earlier in August 2026. <a href="https://www.stats.gov.cn/sj/zxfb/202609/t20260910_1.html">National Bureau of Statistics, Sep 10</a>\n\n',
    quiet: SECTION + '<i>No main release from the National Bureau of Statistics.</i>\n\n',
    failed: UNAVAILABLE,
  },
};
const PAGE = {
  delivered: 'Main releases since the last brief, each linked to its publisher. The AI may cite these lines; it has not read the releases.',
  quiet: 'No main release since the last brief.',
  partial: 'None found. Not read for this brief: BEA, Census Bureau.',
  failed: 'The official publishers could not be read for this brief, so it lists no releases.',
};
const UNREAD = {US: {partial: ['BEA', 'Census Bureau'], failed: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS']}, CN: {failed: ['National Bureau of Statistics']}};
const contractErrors = (edition, payload) => validateDashboardData(payload, {edition, now: NOW}).errors;
const newsSource = {US: ['U.S. Bureau of Economic Analysis', 'BEA'], CN: ['National Bureau of Statistics of China (www.stats.gov.cn)', 'NBS (www.stats.gov.cn)']};

for (const edition of ['US', 'CN']) {
  for (const [status, run] of Object.entries(CASES[edition])) {
    test(`${edition}: "${status}" reaches the post and the dashboard, and nobody is credited without a release`, async () => {
      const fetched = (await run()).data;
      const {message, payload} = briefWith(edition, fetched);
      for (const [kind, words] of Object.entries(POST[edition])) assert.equal(message.includes(words), kind === status, kind + ' in the post');
      assert.equal(payload.newsCoverage.status, status);
      assert.deepEqual(payload.newsCoverage.unread, UNREAD[edition][status] ?? []);
      assert.deepEqual(contractErrors(edition, payload), []);
      const delivered = status === 'delivered', [name, short] = newsSource[edition];
      assert.deepEqual([payload.news.length, payload.sources.includes(name), message.slice(message.indexOf('📎')).includes(short)], [delivered ? 1 : 0, delivered, delivered]);
      const shown = newsPresentation(payload);
      assert.deepEqual([shown.title, shown.status, shown.message], ['Official releases', status, PAGE[status]]);
      // The market readings are published whatever happens to the news.
      assert.match(message, /<b>MARKETS<\/b>/);
      assert.ok(payload.screener.length > 0);
    });
  }

  test(`${edition}: missing readings and missing news are two separate notices`, async () => {
    const health = {status: 'DEGRADED', missing: ['GDP', 'Unemployment'], suspect: []};
    const both = briefWith(edition, (await CASES[edition].failed()).data, {health});
    assert.ok(both.message.includes('⚠️ <b>PARTIAL DATA</b> - some sources unavailable: GDP, Unemployment.\n\n' + UNAVAILABLE));
    assert.deepEqual(both.payload.health.missing, ['GDP', 'Unemployment'], 'the news is not counted among the readings');
    const readingsOnly = briefWith(edition, (await CASES[edition].quiet()).data, {health});
    assert.ok(readingsOnly.message.includes('PARTIAL DATA') && !readingsOnly.message.includes('NEWS UNAVAILABLE'));
  });

  test(`${edition}: a cited release is named by publisher and date, and the AI's silence leaves the releases in place`, async () => {
    const fetched = (await CASES[edition].delivered()).data;
    const analysis = validAnalysis(edition);
    analysis.claims[0].basedOn.push('headline_1');
    const cited = briefWith(edition, fetched, {analysis});
    assert.match(cited.message, /<i>evidence: [^<]+; 📰 <a href="https:[^"]+">(?:BEA, Sep 9|National Bureau of Statistics, Sep 10)<\/a><\/i>/);
    const evidence = additionalEvidence(cited.payload, cited.payload.analysis.claims).find(({key}) => key === 'headline_1');
    assert.deepEqual([evidence.label, evidence.value], ['Release 1', fetched.headlinesList[0]]);
    assert.match(verificationPresentation(cited.payload).message, /A cited release was listed in this brief; what the AI makes of it is not checked\.$/);
    // The model times out: its section says so, and the releases stand.
    const silent = briefWith(edition, fetched, {analysis: ''});
    assert.ok(silent.message.includes(POST[edition].delivered));
    assert.doesNotMatch(silent.message, /evidence:/);
  });

  test(`${edition}: the source list names only sources that supplied a reading`, () => {
    const {payload, message} = pipeline(edition, validAnalysis(edition), {data: {...groundTruth(edition), headlinesList: [], headlinesLinks: []}});
    // The fixture holds index levels, gold, GDP and a watchlist, and nothing else.
    assert.deepEqual(payload.sources, edition === 'US' ? ['FRED', 'Yahoo Finance'] : ['Yahoo Finance', 'China Securities Index Co.', 'World Bank']);
    assert.ok(message.includes('📎 <i>' + (edition === 'US' ? 'FRED · Yahoo Finance' : 'Yahoo Finance · CSI · World Bank') + '</i>'));
  });

  test(`${edition}: a post that is too long shortens the releases first, then the commentary`, async () => {
    const releases = Array.from({length: 3}, (_, i) => ({name: 'Release ' + 'ABC'[i], publisher: 'Example', published: '2026-09-09T12:30:00.000Z', from: 'Example, Sep 9'}));
    const long = (sentence, claims) => {
      const analysis = validAnalysis(edition);
      analysis.claims = Array.from({length: claims}, () => ({...analysis.claims[0], claim: 'Markets remain uncertain. '.repeat(18)}));
      return pipeline(edition, analysis, {data: {...groundTruth(edition), releases, releasesAlso: [{name: 'Release D', url: 'https://example.gov/d'}], releasesRead: {read: true, unread: [], seen: {}},
        headlinesList: Array(3).fill('A long release sentence. '.repeat(sentence)), headlinesLinks: ['https://example.gov/a', 'https://example.gov/b', 'https://example.gov/c']}});
    };
    const further = '<i>Also out: <a href="https://example.gov/d">Release D</a></i>';
    const {message: whole, payload} = long(1, 1);
    assert.ok(whole.includes('• A long release sentence. <a href="https://example.gov/a">Example, Sep 9</a>') && whole.includes(further));
    assert.deepEqual(newsPresentation(payload).also, [{name: 'Release D', url: 'https://example.gov/d'}]);
    const names = SECTION + ['A', 'B', 'C', 'D'].map(letter => '<a href="https://example.gov/' + letter.toLowerCase() + '">Release ' + letter + '</a>').join(', ') + '\n\n';
    const first = long(40, 2).message;
    assert.ok(first.includes(names) && !first.includes('A long release sentence.'));
    assert.match(first, /Markets remain uncertain/, 'the commentary stays whole');
    const second = long(40, 6).message;
    assert.ok(second.includes(names));
    assert.match(second, /Detailed commentary omitted/);
    assert.doesNotMatch(second, /Markets remain uncertain/);
    assert.equal(long(40, 2).payload.news[0].title.startsWith('A long release sentence.'), true, 'the dashboard keeps the sentences');
  });

  test(`${edition}: the digest shortened to fit Telegram keeps the news notice`, async () => {
    const stockDetails = Array.from({length: 160}, (_, i) => ({name: 'Company ' + i, symbol: 'C' + i, price: '$100', change: '+0.50%'}));
    const {message} = briefWith(edition, (await CASES[edition].failed()).data, {data: {stockDetails}});
    assert.match(message, /Digest shortened to fit Telegram/);
    assert.ok(message.includes(UNAVAILABLE));
    assert.ok(message.length <= 4096);
  });

  test(`${edition}: a watchlist alone still credits its source`, () => {
    const data = {_health: {status: 'DEGRADED', missing: ['GDP'], suspect: []}, stockDetails: [{name: 'Acme', symbol: 'ACME', price: '$100', change: '+0.50%'}]};
    assert.ok(pipeline(edition, validAnalysis(edition), {data}).message.includes('📎 <i>Yahoo Finance</i>'));
  });

  test(`${edition}: a brief that never recorded the outcome says so; one whose step broke says it could not read them`, async () => {
    const without = {...groundTruth(edition), headlinesList: [], headlinesLinks: []};
    const {payload, message} = pipeline(edition, validAnalysis(edition), {data: without});
    assert.deepEqual(payload.newsCoverage, {status: 'unknown', unread: [], also: [], seen: {}});
    assert.ok(message.includes('📰 <b>NO RELEASES LISTED</b> - the reason was not recorded.'));
    assert.deepEqual(contractErrors(edition, payload), []);
    assert.equal(newsPresentation(payload).message, 'This brief lists no releases. It does not record why.');
    // The whole step breaks: the fetch still returns its readings.
    const fetch = {US: fetchUs, CN: request => china({previous: LAST, now: RUN, ...request})}[edition];
    const {data} = await fetch({edit: code => code.replace('return {gather,', "return {gather: async () => { throw new Error('broken'); },")});
    assert.deepEqual([data.headlinesList, data.releasesRead, data._health.failed.at(-1)], [[], undefined, {source: 'Official releases', code: '', msg: 'broken'}]);
    const broken = briefWith(edition, data);
    assert.ok(broken.message.includes(UNAVAILABLE));
    assert.deepEqual([broken.payload.newsCoverage.status, contractErrors(edition, broken.payload)], ['failed', []]);
  });

  test(`${edition}: with no market reading at all, the notice, the section and the source line agree`, async () => {
    for (const [status, run] of Object.entries(CASES[edition])) {
      const {data} = await run();
      assert.equal(data._health.status, 'OUTAGE');
      const {message} = pipeline(edition, validAnalysis(edition), {data});
      assert.match(message, /DATA OUTAGE/);
      assert.equal(message.includes(POST[edition][status]), true, status);
      const credits = /📎 <i>([^<]*)<\/i>/.exec(message)[1];
      assert.equal(credits.includes(newsSource[edition][1]), status === 'delivered', credits);
      assert.doesNotMatch(message, /No source answered/);
    }
    const nothing = pipeline(edition, validAnalysis(edition), {data: {_health: {status: 'OUTAGE', failed: [{source: 'ALL', code: 'NO_DATA', msg: ''}], missing: ['ALL']}}}).message;
    assert.doesNotMatch(nothing, /NO RELEASES LISTED|NEWS UNAVAILABLE|OFFICIAL RELEASES/, 'when nothing loaded at all, the outage notice stands alone');
    assert.match(nothing, /📎 <i>No usable data for this brief\.<\/i>/);
  });

  test(`${edition}: the step before the AI carries the releases on unchanged`, async () => {
    const {data} = await CASES[edition].delivered();
    const combined = runNode('combine-all-data' + (edition === 'CN' ? '1' : ''), [{json: {...groundTruth(edition), ...data}}], {state: {}})[0].json;
    for (const key of ['headlines', 'headlinesList', 'headlinesLinks', 'headlinesCount', 'releases', 'releasesAlso', 'releasesRead']) assert.deepEqual(combined[key], data[key], key);
  });
}

test('US: the labour department\'s releases reach the brief through FRED, which keeps the credit', async () => {
  const {data} = await fetchUs({cpi: '2026-09', updated: {CPIAUCSL: '2026-09-10 05:00:00-06'}});
  const {message, payload} = briefWith('US', data, {data: {cpiValue: data.cpiValue}});
  assert.match(message, /• Consumer prices \(CPI\): the Sep 2026 figure is out, shown under Economy\. <a href="https:\/\/www\.bls\.gov\/news\.release\/cpi\.nr0\.htm">BLS, Sep 10<\/a>/);
  assert.deepEqual(payload.sources, ['FRED', 'Yahoo Finance']);
});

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

test('a release sentence is text, never markup', async () => {
  const {data} = await fetchUs({feeds: {BEA: feed(INCOME.replace('Personal income increased', 'Output &amp; income &#8211; up "a lot"'))}});
  const {message, payload} = briefWith('US', data);
  assert.ok(message.includes('• Output &amp; income – up "a lot" $1.0 billion'));
  assert.equal(payload.news[0].title, 'Output & income – up "a lot" $1.0 billion (0.1 percent at a monthly rate) in August.');
});

test('the data contract refuses a release record that contradicts itself', async () => {
  const {payload} = briefWith('US', (await CASES.US.partial()).data);
  const errorsAfter = (change, base = payload) => {
    const copy = structuredClone(base);
    change(copy);
    return contractErrors('US', copy).join(' ');
  };
  assert.match(errorsAfter(copy => { copy.newsCoverage.status = 'delivered'; }), /newsCoverage/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.status = 'quiet'; }), /a quiet day needs every publisher read/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.unread = []; }), /must name who could not be read/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.status = 'empty'; }), /newsCoverage\.status/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.code = '429'; }), /newsCoverage\.code/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.also = [{name: 'x', url: 'javascript:alert(1)'}]; }), /newsCoverage\.also\[0\]\.url/);
  assert.match(errorsAfter(copy => { copy.newsCoverage.seen = {'GDP|Q3': 'yesterday'}; }), /newsCoverage\.seen/);
  const {payload: delivered} = briefWith('US', (await CASES.US.delivered()).data);
  assert.match(errorsAfter(copy => { copy.news[0].published = 'soon'; }, delivered), /news\[0\]\.published/);
  assert.match(errorsAfter(copy => { copy.news[0].from = ''; }, delivered), /news\[0\]\.from/);
  // Briefs published before W77 name their news feed, and those before W76 name nothing. Both stay valid.
  assert.equal(errorsAfter(copy => { copy.newsCoverage = {source: 'MarketWatch', status: 'failed'}; }), '');
  assert.match(errorsAfter(copy => { copy.newsCoverage = {source: 'MarketWatch', status: 'failed'}; copy.sources.push('MarketWatch'); }), /sources/);
  assert.equal(errorsAfter(copy => { delete copy.newsCoverage; }), '');
});

test('the dashboard keeps the older briefs\' own words: headlines from a feed, or why there are none', () => {
  const headline = [{title: 'A headline', url: null, factKey: 'headline_1'}];
  const shown = (news, newsCoverage) => { const {title, status, message, also} = newsPresentation({edition: 'CN', news, newsCoverage}); return [title, status, message, also]; };
  const title = 'Headlines fetched for this brief';
  const caption = 'Each title was fetched for this edition and may be cited by the AI, which has not read the articles. Publication dates were not captured.';
  assert.deepEqual(shown(headline), [title, 'delivered', caption, []]);
  assert.deepEqual(shown(headline, {source: 'Google News', status: 'delivered'}), [title, 'delivered', caption, []]);
  assert.deepEqual(shown([], {source: 'Google News', status: 'failed'}), [title, 'failed', 'Google News could not be read for this brief, so it has no headlines.', []]);
  assert.deepEqual(shown([]), [title, 'unknown', 'This brief has no headlines. It does not record whether its news source answered.', []]);
});

test('the page has a place for the title, the caption, the lines and the further releases', () => {
  const html = readFileSync('docs/index.html', 'utf8'), app = readFileSync('docs/app.js', 'utf8');
  assert.match(html, /<span class="news-title">Official releases<\/span><\/h2>\s+<p class="hint"><\/p>\s+<ol class="news-list"><\/ol>\s+<p class="hint news-also" hidden><\/p>/);
  for (const part of ['.news-title', '.news-section .hint', '.news-list', '.news-also']) assert.ok(app.includes("querySelector('" + part + "')"), part);
});
