import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {writeBrief} from './helpers/n8n.mjs';

// What a brief of official figures says (W80), in the post and in the page's file. The figures here are made up; the
// readers that take them from the publishers have tests of their own (official-figures, official-releases).
const NOW = {US: '2026-12-30T13:00:30.000Z', CN: '2026-12-30T08:30:30.000Z'};
const GOLD = {at: '2026-11', value: 3500, beforeAt: '2026-10', before: 3600};
const FIGURES = {
  US: {
    yields: {at: '2026-12-29', y2: 4.54, y10: 4.94}, fedRange: {at: '2026-12-10', low: 4, high: 4.25}, stress: {at: '2026-12-25', value: -1.4},
    dollar: {at: '2026-12-25', value: 120.16, beforeAt: '2026-12-24', before: 120.4}, gold: GOLD, oil: {at: '2026-11', value: 80.5, beforeAt: '2026-10', before: 82.25},
    gdp: {at: '2026-Q3', value: 3.1}, cpi: {at: '2026-11', value: 3.1}, unemployment: {at: '2026-11', value: 4.4},
  },
  CN: {
    bond: {at: '2026-12-29', value: 1.62}, yuan: {at: '2026-12-29', value: 6.822430, beforeAt: '2026-12-28', before: 6.728972}, gold: GOLD,
    cpi: {at: '2026-11', value: 0.4}, ppi: {at: '2026-11', value: 4.1}, pmi: {at: '2026-11', value: 49.8}, gdp: {at: '2025', value: 4.9321}, unemployment: {at: '2025', value: 4.713},
  },
};
const RELEASE = {name: 'Durable goods orders', period: 'November 2026', publisher: 'Census Bureau', from: 'Census Bureau, Dec 30', published: '2026-12-30T13:30:00.000Z',
  text: 'New orders for manufactured durable goods in November 2026 rose 0.7 percent.', url: 'https://www.census.gov/durable'};
const MEMORY = {since: '2026-12-01T13:00:00.000Z', shown: {}, months: {}, days: {}};
const LIST = {
  US: {status: 'delivered', checked: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS'], gaps: [], pending: {}, notes: ['Census Bureau links open the newest release.'], items: [RELEASE], memory: MEMORY},
  CN: {status: 'quiet', checked: ['National Bureau of Statistics'], gaps: [], pending: {}, notes: ['None. Checked: National Bureau of Statistics.'], items: [], memory: MEMORY},
};
const HEALTHY = {status: 'OK', missing: []};
const call = (date, result, scoredDate, sentiment = 'Bearish') => ({date, sentiment, phase: 'beta', priorDate: date, scoredDate, result, actualChange: '-7.77%'});
const recordOf = (...calls) => ({mpLedger: {US: calls, CN: calls}, mpTrackRecord: {US: calls.filter(({result}) => result), CN: calls.filter(({result}) => result)}});
const CALLS = [call('2026-12-21', 'hit', '2026-12-22'), call('2026-12-22', 'miss', '2026-12-23'), call('2026-12-23', 'hit', '2026-12-24'), call('2026-12-24', 'flat', '2026-12-28'), call('2026-12-28')];

const brief = (edition, {change = {}, now = NOW[edition], health = HEALTHY, state = recordOf(...CALLS), ...run} = {}) => {
  const figures = Object.fromEntries(Object.entries({...FIGURES[edition], ...change}).filter(([, figure]) => figure));
  return writeBrief(edition, {figures, officialReleases: LIST[edition], _health: health, ...run}, {state, now});
};
const contractErrors = (edition, payload, now = NOW[edition]) => validateBrief(payload, {edition, now: Date.parse(now)}).errors;
const sectionOf = ({payload}, id) => payload.sections.find(section => section.id === id);
const plain = html => html.replaceAll(/<[^>]+>/g, '').replaceAll('&amp;', '&');

test('the US post, word for word', () => {
  assert.equal(brief('US').message, `🏛️ <b>MoatPillar</b> · US Daily Brief · <i>Beta</i>
<i>Wednesday, December 30, 2026</i>

🏦 <b>RATES</b>
10Y <code>4.94%</code> · 2Y <code>4.54%</code> · Curve <code>+0.40%, flat</code> <i>(all Dec 29)</i> · Fed <code>4.00–4.25%</code> <i>(since Dec 10)</i>

🌡️ <b>GLOBAL FINANCIAL STRESS</b> · <i>Dec 25</i>
<code>-1.40</code> Markets showed less strain than their historical norm, which is zero. The figures run two business days behind.
<i>What changed in borrowing conditions, and what would you check before calling this investor fear?</i>

💹 <b>MARKETS</b>
US dollar, Fed index <code>120.16</code> ▼ -0.20% <i>(Dec 24 to Dec 25)</i>
Gold, November average <code>$3,500</code> <i>(Oct $3,600)</i>
Oil WTI, November average <code>$80.50</code> <i>(Oct $82.25)</i>

🏛️ <b>ECONOMY</b>
GDP <code>+3.1%</code> <i>(third quarter, annual rate)</i> · Consumer prices <code>+3.1%</code> · Unemployment <code>4.4%</code> <i>(both Nov)</i>
<i>Consumer prices: the change over twelve months.</i>

📢 <b>OFFICIAL RELEASES</b> · <i>since the last brief</i>
• New orders for manufactured durable goods in November 2026 rose 0.7 percent. <a href="https://www.census.gov/durable">Census Bureau, Dec 30</a>
<i>Census Bureau links open the newest release.</i>

🔎 <b>LOOK IT UP</b>
US shares, at FRED: <a href="https://fred.stlouisfed.org/series/SP500">S&amp;P 500</a> · <a href="https://fred.stlouisfed.org/series/DJIA">Dow</a>
<i>Did the day change what these companies earn, or only what people pay for them?</i>

🎯 <b>TRACK RECORD</b>
2 of 3 calls right, 1 more too flat to judge, up to Dec 28. The AI's daily call rests until we may use a yardstick for it.

ℹ️ <b>ABOUT THIS BRIEF</b>
📎 <i>Federal Reserve · US Treasury · Office of Financial Research, accessed Dec 30 · US Bureau of Economic Analysis · US Census Bureau · World Bank, CC BY 4.0 · US Bureau of Labor Statistics, accessed Dec 30</i>
<i>BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.</i>
🔗 <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a> · <a href="https://github.com/creator35lwb-web/MoatPillar">Open source</a>
<i>Information only, not financial advice.</i>`);
});

test('the China post, word for word', () => {
  assert.equal(brief('CN').message, `🏛️ <b>MoatPillar</b> · China Daily Brief · <i>Beta</i>
<i>Wednesday, December 30, 2026</i>

🏦 <b>RATES</b>
10Y government bond <code>1.62%</code> <i>(Dec 29)</i>

💹 <b>MARKETS</b>
USD/CNY <code>6.822</code> ▲ +1.4%
<i>Yuan weaker against the dollar · Dec 28 to Dec 29, calculated from European Central Bank rates</i>
Gold, November average <code>$3,500</code> <i>(Oct $3,600)</i>

🏛️ <b>ECONOMY</b>
Consumer prices <code>+0.4%</code> · Producer prices <code>+4.1%</code> · Factory survey <code>49.8</code> <i>(all Nov)</i> · GDP <code>+4.93%</code> · Unemployment <code>4.71%</code> <i>(both 2025)</i>
<i>Prices and GDP: the change on a year earlier. A factory survey above 50 means growth on the month before.</i>

📢 <b>OFFICIAL RELEASES</b> · <i>since the last brief</i>
<i>None. Checked: National Bureau of Statistics.</i>

🔎 <b>LOOK IT UP</b>
China's shares: Shanghai (<a href="https://www.sse.com.cn/">上海证券交易所</a>) · Shenzhen (<a href="https://www.szse.cn/">深圳证券交易所</a>)
Price against earnings of the CSI 300: China Securities Index (<a href="https://www.csindex.com.cn/">中证指数有限公司</a>)
<i>A 10-year government bond pays 1.62% a year. How much more should a share offer you, and why?</i>

🎯 <b>TRACK RECORD</b>
2 of 3 calls right, 1 more too flat to judge, up to Dec 28. The AI's daily call rests until we may use a yardstick for it.

ℹ️ <b>ABOUT THIS BRIEF</b>
📎 <i>中华人民共和国财政部 (Ministry of Finance) · National Bureau of Statistics of China (www.stats.gov.cn) · European Central Bank · World Bank, CC BY 4.0</i>
🔗 <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a> · <a href="https://github.com/creator35lwb-web/MoatPillar">Open source</a>
<i>Information only, not financial advice.</i>`);
});

test('the page\'s file says the same as the post: every figure, change, day, sentence, question and credit', () => {
  for (const edition of ['US', 'CN']) {
    const written = brief(edition), {payload} = written, post = plain(written.message);
    assert.deepEqual(contractErrors(edition, payload), []);
    for (const {title, day, value, rows = [], links = [], text, ask} of payload.sections) {
      for (const words of [title.toUpperCase(), day, value, text, ask, ...rows.flatMap(row => [row.label, row.value, row.change, row.note, row.text]), ...links.flatMap(({lead, items}) => [lead, ...items.map(({name}) => name)])]) {
        if (words) assert.ok(post.includes(words), edition + ': ' + words);
      }
      for (const {items} of links) for (const {url} of items) assert.ok(written.message.includes('href="' + url + '"'));
    }
    for (const {name, note, licence, statement} of payload.credits) for (const words of [name, note, licence?.name, statement]) if (words) assert.ok(post.includes(words), words);
    assert.deepEqual([payload.schemaVersion, payload.edition, payload.generatedAt, payload.dateLabel, payload.health], [3, edition, NOW[edition], 'Wednesday, December 30, 2026', HEALTHY]);
    assert.equal(written.commitMessage, 'Publish ' + edition + ' dashboard data - Wednesday, December 30, 2026');
    assert.deepEqual(payload.officialReleases, LIST[edition]);
    // The calls behind the record, with their results. What the market did on those days is an index's figure.
    assert.deepEqual(payload.history.map(({date, sentiment, result}) => [date, sentiment, result]), CALLS.map(({date, sentiment, result}) => [date, sentiment, result ?? null]));
    assert.deepEqual([payload.phase, payload.trackRecord], ['beta', {status: 'paused', since: '2026-12-21', upTo: '2026-12-28'}]);
    assert.ok(!JSON.stringify(written).replace(JSON.stringify(written.state), '').includes('7.77'));
  }
  // The page has room for the longer names.
  assert.deepEqual(sectionOf(brief('US'), 'rates').rows.map(({label, name}) => [label, name]), [['10Y', '10-year Treasury'], ['2Y', '2-year Treasury'],
    ['Curve', 'Curve, 10-year less 2-year'], ['Fed', 'Federal Reserve, target range']]);
});

test('words stay words: markup in a release is shown as typed, and only a web address becomes a link', () => {
  const post = (text, url) => brief('US', {officialReleases: {...LIST.US, items: [{...RELEASE, text, url}]}}), typed = 'Orders rose <b>0.7</b> percent & "more".';
  const {message, payload: {officialReleases: {items: [kept]}}} = post(typed, RELEASE.url);
  assert.ok(message.includes('• Orders rose &lt;b&gt;0.7&lt;/b&gt; percent &amp; "more". <a href="https://www.census.gov/durable">Census Bureau, Dec 30</a>\n'));
  assert.deepEqual([kept.text, kept.url], [typed, RELEASE.url]);
  for (const url of ['javascript:alert(1)', 'ftp://www.census.gov/durable', 'https://www.census.gov/"onclick="x', 'https://name:word@www.census.gov/', '//www.census.gov/durable', 7, null, undefined]) {
    const {message: plainPost, payload} = post(RELEASE.text, url);
    assert.ok(plainPost.includes('• ' + RELEASE.text + ' Census Bureau, Dec 30\n'), String(url));
    assert.equal(payload.officialReleases.items[0].url, null, String(url));
  }
});

test('what rounds to zero has no sign, no arrow and no direction', () => {
  const {dollar, yields} = FIGURES.US, {yuan} = FIGURES.CN;
  const us = brief('US', {change: {dollar: {...dollar, before: 120.161}, yields: {...yields, y2: 4.94}, stress: {at: '2026-12-25', value: -0.04}, cpi: {at: '2026-11', value: -0.04}, gdp: {at: '2026-Q3', value: 0}}});
  assert.match(us.message, /US dollar, Fed index <code>120\.16<\/code> • 0\.00% /);
  assert.match(us.message, /Curve <code>0\.00%, flat<\/code>/);
  assert.match(us.message, /<code>-0\.04<\/code> Markets showed about as much strain as their historical norm/);
  assert.match(us.message, /GDP <code>0\.0%<\/code>.* · Consumer prices <code>0\.0%<\/code>/);
  const cn = brief('CN', {change: {yuan: {...yuan, before: 6.8225}}});
  assert.match(cn.message, /USD\/CNY <code>6\.822<\/code> • 0\.0%\n<i>Yuan steady against the dollar · /);
  for (const [edition, written] of [['US', us], ['CN', cn]]) assert.deepEqual(contractErrors(edition, written.payload), []);
});

test('a change up and a change down: the arrow, the sign and the word agree', () => {
  for (const [before, line] of [[7, '▼ -2.5%\n<i>Yuan stronger'], [6.7, '▲ +1.8%\n<i>Yuan weaker']]) assert.ok(brief('CN', {change: {yuan: {...FIGURES.CN.yuan, before}}}).message.includes('<code>6.822</code> ' + line + ' against the dollar'), line);
  for (const [value, words] of [[2.5, '<code>+2.50</code> Markets showed more strain than'], [-2.5, '<code>-2.50</code> Markets showed less strain than']]) assert.ok(brief('US', {change: {stress: {at: '2026-12-25', value}}}).message.includes(words), words);
  for (const [y2, words] of [[5, '-0.06%, inverted'], [4.45, '+0.49%, flat'], [4.44, '+0.50%, normal']]) assert.ok(brief('US', {change: {yields: {...FIGURES.US.yields, y2}}}).message.includes('Curve <code>' + words + '</code>'), words);
  // Without the day before there is a level and no change.
  const alone = {at: '2026-12-25', value: 120.16};
  assert.ok(brief('US', {change: {dollar: alone}}).message.includes('US dollar, Fed index <code>120.16</code> <i>(Dec 25)</i>'));
  assert.ok(brief('CN', {change: {yuan: {at: '2026-12-29', value: 6.82243}}}).message.includes('USD/CNY <code>6.822</code> <i>(Dec 29, calculated from European Central Bank rates)</i>\nGold'));
});

test('a figure of a year ago or more names its year', () => {
  const months = at => ({...FIGURES.US.cpi, at});
  for (const [at, note] of [['2026-01', 'Jan'], ['2025-12', 'Dec 2025'], ['2024-12', 'Dec 2024']]) assert.ok(brief('US', {change: {cpi: months(at)}}).message.includes('Consumer prices <code>+3.1%</code> <i>(' + note + ')</i>'), note);
  for (const [at, note] of [['2026-Q1', 'first quarter'], ['2025-Q4', 'fourth quarter 2025']]) assert.ok(brief('US', {change: {gdp: {at, value: 3.1}}}).message.includes('<i>(' + note + ', annual rate)</i>'), note);
  assert.ok(brief('US', {change: {fedRange: {...FIGURES.US.fedRange, at: '2025-12-11'}}}).message.includes('<i>(since Dec 11, 2025)</i>'));
  // In January, December is last month.
  assert.ok(brief('US', {now: '2027-01-04T13:00:30.000Z'}).message.includes('<i>(all Dec 29)</i>'));
});

test('a figure that was not read is left out with its publisher\'s credit, and so is a section that has none', () => {
  // The words of its own row, and the publisher when it supplies nothing else in these briefs.
  const OF = {
    US: {yields: ['10Y', 'US Treasury'], fedRange: ['Fed <code>'], stress: ['GLOBAL FINANCIAL STRESS', 'Office of Financial Research'], dollar: ['US dollar'], gold: ['Gold'], oil: ['Oil'],
      gdp: ['GDP', 'US Bureau of Economic Analysis'], cpi: ['Consumer prices'], unemployment: ['Unemployment']},
    CN: {bond: ['RATES', '财政部'], yuan: ['USD/CNY', 'European Central Bank'], gold: ['Gold'], cpi: ['Consumer prices'], ppi: ['Producer prices'], pmi: ['actory survey'], gdp: ['GDP <code>'], unemployment: ['Unemployment']},
  };
  for (const [edition, figures] of Object.entries(OF)) {
    assert.deepEqual(Object.keys(figures), Object.keys(FIGURES[edition]));
    for (const [key, words] of Object.entries(figures)) {
      const written = brief(edition, {change: {[key]: undefined}, health: {status: 'DEGRADED', missing: [key]}});
      for (const word of words) {
        assert.ok(brief(edition).message.includes(word), word);
        assert.ok(!written.message.includes(word), edition + ' without ' + key + ': ' + word);
      }
      assert.ok(written.message.includes('⚠️ <b>PARTIAL DATA</b> - not available for this brief: ' + key + '.\n\n'));
      assert.deepEqual(contractErrors(edition, written.payload), []);
      assert.doesNotMatch(written.message, /undefined|NaN|null|\n\n\n/);
    }
  }
  // Without the bond's yield the question asks without it, and the explanation goes with the last figure it is about.
  assert.ok(brief('CN', {change: {bond: undefined}}).message.includes('<i>How much more than a government bond should a share offer you, and why?</i>'));
  const surveyOnly = brief('CN', {change: {cpi: undefined, ppi: undefined, gdp: undefined}}).message;
  assert.ok(surveyOnly.includes('\n<i>A factory survey above 50 means growth on the month before.</i>') && !surveyOnly.includes('Prices and GDP'));
});

test('an outage is told in the post and never published, also when a few figures were read', () => {
  const missing = Object.keys(FIGURES.US).slice(2), health = {status: 'OUTAGE', missing};
  const {message, payload, logs} = brief('US', {change: Object.fromEntries(missing.map(key => [key, undefined])), health});
  assert.ok(message.includes('\n\n🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief: ' + missing.join(', ') + '.\n\n🏦 <b>RATES</b>\n10Y '));
  assert.equal(payload, null);
  assert.match(logs.join('\n'), /\[MarketPulse\]\[PUBLISH-GUARD\] dashboard publish SKIPPED \(figures=2, health=OUTAGE\)/);
  // A run that does not say how it went is not published either.
  for (const _health of [undefined, null, {}, {status: 'ok', missing: []}]) assert.equal(brief('US', {_health}).payload, null);
});

test('the record counts what was graded, and a paused day adds nothing', () => {
  const told = (...calls) => sectionOf(brief('US', {state: recordOf(...calls)}), 'record').text, RESTS = 'The AI\'s daily call rests until we may use a yardstick for it.';
  assert.equal(told(), RESTS);
  assert.equal(told(call('2026-12-28')), RESTS);
  assert.equal(told(call('2026-12-24', 'flat', '2026-12-28')), RESTS);
  assert.equal(told(...CALLS.slice(0, 2)), '1 of 2 calls right, up to Dec 23. ' + RESTS);
  assert.equal(told(...CALLS), '2 of 3 calls right, 1 more too flat to judge, up to Dec 28. ' + RESTS);
  // A call or a grade from before the beta is not part of it, and a record that cannot be read breaks nothing.
  const {phase, ...before} = CALLS[0];
  assert.equal(phase, 'beta');
  assert.equal(told(before, ...CALLS.slice(1, 2)), '0 of 1 calls right, up to Dec 23. ' + RESTS);
  for (const state of [{}, {mpLedger: null, mpTrackRecord: 7}, {mpTrackRecord: {US: 'x'}}]) assert.equal(sectionOf(brief('US', {state}), 'record').text, RESTS);
  // The same record a week later, after seven briefs without a call.
  const later = brief('US', {now: '2027-01-06T13:00:30.000Z'});
  assert.equal(sectionOf(later, 'record').text, told(...CALLS));
  assert.deepEqual(later.state, recordOf(...CALLS));
});

test('of what a run carries, only its figures, its releases and its health are read', () => {
  // The fields of the briefs before W80, and an answer of the AI, as an old run carries them.
  const OLD = {sp500: 'PLANTED', sp500Change: 'PLANTED', lpr1y: 'PLANTED', fearGreedValue: 'PLANTED', headlinesList: ['PLANTED'], headlinesLinks: ['https://planted.example/'], watchlistSummary: 'PLANTED', stockDetails: [{name: 'PLANTED'}],
    longTermReading: {verdict: 'PLANTED'}, analysis: 'PLANTED', text: 'PLANTED', sentiment: 'PLANTED', trackRecordAccuracy: 'PLANTED', _verification: {approved: true, status: 'PASS'}, dashboardJson: 'PLANTED'};
  for (const edition of ['US', 'CN']) {
    const {message, payload} = brief(edition, OLD), clean = brief(edition);
    assert.deepEqual([message, payload], [clean.message, clean.payload]);
    // An old run started again by hand has no figure of the new kind: an outage, without one of its values.
    const again = writeBrief(edition, {...OLD, _health: {status: 'OK', missing: [], suspect: []}}, {now: NOW[edition]});
    assert.ok(again.message.includes('🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief.\n\n⚠️ <b>RELEASES UNAVAILABLE</b>'));
    assert.ok(again.message.includes('<i>No source could be read for this brief.</i>'));
    assert.ok(!/PLANTED|planted/.test(again.message));
    assert.equal(again.payload, null);
  }
});
