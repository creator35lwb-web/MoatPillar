import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {validAnalysis, pipeline} from './helpers/n8n.mjs';
import {verificationPresentation} from '../docs/dashboard-state.mjs';

// The brief describes what the dated evidence shows and never says where prices go next (W70).
const require = createRequire(import.meta.url);
const forecast = require('../src/n8n/no-forecasts.js');
const policy = require('../src/n8n/analysis-policy.js');
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// Published between July and December 2026.
const PUBLISHED_FORECASTS = [
  'Technical signals point to momentum above the long term trend and sentiment is balanced, suggesting the near term environment is supportive of continued modest upside.',
  'Equities remain below their long‑term moving average, suggesting continued weakness.',
  'For a value‑oriented view the environment offers limited upside and thin safety cushions.',
  'Value‑oriented investors may find the current setting offering limited upside and a thin margin of safety.',
  'The market continues to show signs of being overvalued, and fear is still present, indicating a potential downturn.',
  'Multiple headlines highlight a trade truce that is expected to lift stocks, suggesting upbeat news sentiment',
  'Prominent investors raise concerns regarding potential severe market drops as key index benchmarks touch record levels.',
];
// Written for the test: other shapes, and forecasts phrased as a possibility.
const FORECASTS = [
  'Stocks could fall further.', 'Equities may extend their gains.', 'The index might soon rebound.', 'Prices are likely to rise.', 'The rally is set to continue.',
  'Analysts expect the index to climb.', 'Shares look poised for a rebound.', 'There is room for further gains in equities.', 'Further gains in stocks look likely; more upside remains.',
  'Further gains are likely for equities.', 'The outlook for Chinese equities is bright.', 'The breadth of the market signals further gains.', 'Easing volatility will likely lift stocks.', 'Headlines warn of a potential sell‑off in equities.',
  // From the independent review of 2026-12-28.
  'The index is likely to move higher.', 'Stocks will end higher.', 'The market could see a correction.', 'The dollar may fall.', 'U.S. stocks could rise tomorrow.',
  // What moves is the price, whatever the verb; and the instruments beside the indices.
  'The rally may be running out of steam.', 'The market will probably remain volatile.', 'Stocks may struggle in the sessions to come.', 'A deeper correction may follow.',
  'Oil could climb further on supply worries.', 'Crude prices are likely to ease.', 'Volatility is likely to rise.', 'The yuan is set to weaken.', 'Tencent may recover some ground.',
  'Could stocks fall further?', 'Investors expect equities to extend their gains.', 'Easing tension would lift the dollar.', 'A crisis of this kind could impact technology stocks.',
  // Set phrases.
  'The market is due for a correction.', 'Equities are vulnerable to a deeper pullback.', 'Futures point to a weaker open.', 'The trend favours higher equity prices.',
  'A pullback cannot be ruled out for stocks.', 'Improving breadth bodes well for equities.', 'More volatility lies ahead for the market.', 'Technical damage leaves stocks open to further losses.',
];
const DESCRIPTIONS = [
  'The index rose in the last session.', 'The index rose in the latest session.', 'Broad equity indices nudged higher and the market remains anchored above its long‑term trend, suggesting continued, though limited, buying interest.',
  'While long‑term valuations appear stretched, today’s market shows modest upside amid reduced volatility.', 'Factory activity surveys point to continued contraction in manufacturing operations.',
  'The dominant mainland benchmark remains beneath its long-term trendline, signaling sustained technical weakness.', 'Broader pricing offers theoretical downside protection.',
  'Stocks fell as downside volatility persisted.', 'High valuations offer equities little room for error.', 'Inflation is expected to decrease.', 'There are indications of a potential economic slowdown.',
  'Value investors may find the backdrop less supportive than in recent days.', 'Financial commentary highlights concerns regarding potential traps in equity rebounds.',
  'Stocks held their May advance.', 'Inflation could rise again.', 'Benchmarks continued to drift lower while turnover rose.', 'Our short term outlook holds steady at cautiously bullish as broad index gains offset anxiety.',
  'Price is what you pay; value is what you get.', '', undefined,
  // A cause, a schedule, a reading of the past, the economy, and a direction-free mention are not forecasts.
  'Market sentiment remained cautious due to high valuations.', 'The market was closed in May.', 'The market will be closed on Friday.', 'The exchange will close early.',
  'The decline in stocks may reflect lower turnover.', 'Oil could push inflation higher.', 'Consumer prices may rise.', 'The labor market could soften.', 'Markets expect rates to fall.',
  'Stocks fell as tariffs could hurt exports.', 'Discussed topics may impact the market.', 'Broad equities showed signs of continued strength since October.',
  'Stocks posted gains ahead of the holiday.', "Stocks closed higher before next week's inflation report.", 'Factory activity contracted, which may weigh on growth.',
  'Job gains may slow.', 'Investors may continue to weigh stocks against bonds.',
];

test('a sentence that says where prices go next is recognized, also as a possibility', () => {
  for (const sentence of [...PUBLISHED_FORECASTS, ...FORECASTS]) assert.equal(forecast.predicts(sentence), true, sentence);
});

test('a sentence that describes the session, the economy or the view is left alone', () => {
  for (const sentence of DESCRIPTIONS) assert.equal(forecast.predicts(sentence), false, String(sentence));
});

test('"they" and "it" are read with the sentence before them', () => {
  assert.equal(forecast.predicts('They could fall next session.', 'Prices rose.'), true);
  assert.equal(forecast.predicts('It may slip again.', 'The index rose.'), true);
  assert.equal(forecast.predicts('They could fall next year.', 'Exports rose while stocks slipped.'), false, 'which of the two is meant is not certain');
  assert.equal(forecast.predicts('It could rise again.', 'Inflation eased.'), false);
  assert.equal(forecast.predicts('They could fall next session.'), false);
});

test('a sentence is never cut after an abbreviation, and a fragment never stands alone', () => {
  for (const [text, sentences] of [
    ['U.S. stocks rose yesterday. Stocks could fall.', ['U.S. stocks rose yesterday.', 'Stocks could fall.']],
    ['Shares rose in the U.S. The dollar slipped.', ['Shares rose in the U.S.', 'The dollar slipped.']],
    ['The U.S. Treasury sold bonds. Yields fell.', ['The U.S. Treasury sold bonds.', 'Yields fell.']],
    ['Apple Inc. rose. Mr. Powell spoke at noon, i.e. before the close.', ['Apple Inc. rose.', 'Mr. Powell spoke at noon, i.e. before the close.']],
    ['“Stocks rose.” Volume fell! Was it broad? Yes.', ['“Stocks rose.”', 'Volume fell!', 'Was it broad?', 'Yes.']],
    ['', ['']],
  ]) assert.deepEqual(policy.sentencesOf(text), sentences);
  const drop = word => sentence => sentence.includes(word);
  assert.deepEqual(policy.keepSentences('Stocks could fall. U.S.', drop('could')), {text: '', trimmed: true});
  assert.deepEqual(policy.keepSentences('Quiet.', drop('could')), {text: 'Quiet.', trimmed: false});
  // The two older rules cut text the same way.
  assert.deepEqual(policy.applyEditorialRules({...validAnalysis('US'), interpretation: 'U.S. investors should buy stocks.'}).reasonCodes, ['ADVICE_ONLY_TEXT']);
  const reader = require('../src/n8n/reader-instructions.js');
  assert.deepEqual(reader.apply({...validAnalysis('US'), interpretation: 'Buy U.S. stocks now.'}).reasonCodes, ['ADVICE_ONLY_TEXT']);
});

const bullish = edition => {
  const base = validAnalysis(edition), [first] = base.claims;
  return {...base, sentiment: 'Cautiously Bullish', claims: [
    {...first, claim: 'Broad equities advanced.', direction: 'supports_bullish'},
    {...first, claim: 'Volatility eased.', direction: 'supports_bullish'},
    {...first, claim: 'Turnover was steady.', direction: 'neutral'},
  ]};
};

for (const edition of ['US', 'CN']) {
  test(`${edition}: a forecasting sentence is left out and the rest is published word for word`, () => {
    const kept = 'The index rose in the last session.';
    for (const sentence of PUBLISHED_FORECASTS) {
      const run = pipeline(edition, {...bullish(edition), interpretation: `${kept} ${sentence.replace(/[^.]$/, '$&.')} Breadth stayed narrow.`, wisdom: sentence});
      assert.equal(run.data._verification.status, 'PASS', sentence);
      assert.equal(run.payload.analysis.interpretation, `${kept} Breadth stayed narrow.`);
      assert.equal(run.payload.analysis.wisdom, '');
      assert.deepEqual([...run.data._verification.notes], ['FORECAST_TRIMMED']);
      assert.ok(run.message.includes(kept));
      assert.equal(run.state.mpLedger[edition].length, 1, 'the call is still stored and compared');
    }
  });

  test(`${edition}: a description passes untouched`, () => {
    const analysis = {...bullish(edition), interpretation: 'The index rose in the last session.'};
    const run = pipeline(edition, analysis);
    assert.equal(run.payload.analysis.interpretation, analysis.interpretation);
    assert.deepEqual([...run.data._verification.notes], []);
    assert.equal(run.payload.analysis.claims.length, 3);
  });

  test(`${edition}: a forecasting claim goes out with its evidence while the view still stands`, () => {
    const analysis = bullish(edition);
    analysis.claims[1].claim = 'Easing volatility suggests further gains for equities.';
    const run = pipeline(edition, analysis);
    assert.equal(run.data._verification.status, 'PASS');
    assert.deepEqual(run.payload.analysis.claims.map(claim => claim.text), ['Broad equities advanced.', 'Turnover was steady.']);
    assert.equal(run.data._verification.checked, 2);
    assert.equal(run.state.mpLedger[edition].at(-1).claims.length, 2);
    assert.doesNotMatch(run.message, /further gains/);
  });

  test(`${edition}: the commentary is withheld when too little is left, and readers are told why`, () => {
    const noSupport = bullish(edition);
    noSupport.claims[0].claim = 'Equities may extend their gains.';
    noSupport.claims[1].claim = 'Stocks could rebound further.';
    noSupport.claims.push({...noSupport.claims[2], claim: 'Breadth was narrow.'});
    const oneLeft = bullish(edition);
    oneLeft.claims.pop();
    oneLeft.claims[1].claim = 'Stocks could rebound further.';
    for (const analysis of [noSupport, oneLeft]) {
      const run = pipeline(edition, analysis);
      assert.deepEqual([...run.data._verification.reasonCodes], ['FORECAST_IN_CLAIM']);
      assert.match(run.message, /AI commentary withheld because it included a price forecast\. The source data is shown above/);
      assert.match(verificationPresentation(run.payload).message, /withheld because it included a price forecast\./);
      assert.equal(run.state.mpLedger, undefined, 'a withheld commentary stores no call');
    }
    for (const interpretation of ['Stocks could fall further.', 'U.S. stocks could rise tomorrow.']) {
      const run = pipeline(edition, {...bullish(edition), interpretation});
      assert.deepEqual([...run.data._verification.reasonCodes], ['FORECAST_ONLY_TEXT']);
      assert.equal(run.state.mpLedger, undefined);
      assert.doesNotMatch(run.message, /could (?:fall|rise)|U\.S\./);
    }
  });

  test(`${edition}: a view that leans one way needs a claim that points that way`, () => {
    const neutral = {...bullish(edition), claims: bullish(edition).claims.map(claim => ({...claim, direction: 'neutral'}))};
    const run = pipeline(edition, neutral);
    assert.deepEqual([...run.data._verification.reasonCodes], ['VIEW_UNSUPPORTED']);
    assert.match(run.message, /AI commentary withheld: none of its claims supported its view/);
    assert.match(verificationPresentation(run.payload).message, /none of its claims supported its view/);
    assert.equal(run.state.mpLedger, undefined, 'no call is stored');
    assert.equal(pipeline(edition, {...neutral, sentiment: 'Neutral'}).data._verification.status, 'PASS');
    const twoLeft = {...neutral, sentiment: 'Neutral', claims: neutral.claims.map((claim, index) => index ? claim : {...claim, claim: 'Stocks could rise.'})};
    assert.equal(pipeline(edition, twoLeft).data._verification.checked, 2, 'a neutral view stands on two claims');
  });

  test(`${edition}: a view that only the forecast carried is withheld with it`, () => {
    // China, 2026-12-10: "…which could buoy local chipmakers" was one of two bullish claims against two bearish ones.
    const [first] = bullish(edition).claims;
    const claims = [{...first, claim: 'Inflows could buoy local chipmakers.'}, first,
      {...first, claim: 'The index trades below its trend.', direction: 'supports_bearish'}, {...first, claim: 'Factory surveys contracted.', direction: 'supports_bearish'}];
    assert.deepEqual([...pipeline(edition, {...bullish(edition), claims}).data._verification.reasonCodes], ['FORECAST_IN_CLAIM']);
    assert.equal(pipeline(edition, {...bullish(edition), claims: claims.slice(0, 3)}).data._verification.status, 'PASS', 'one for, one against: the view still stands');
  });

  test(`${edition}: when the last claim on the headlines goes, so does what the paragraph says of them`, () => {
    const analysis = {...bullish(edition), interpretation: 'Equities advanced. Trade headlines conveyed a more optimistic tone. Breadth stayed narrow.'};
    analysis.claims.push({...analysis.claims[0], claim: 'Headlines describe a truce that is expected to lift stocks.', basedOn: ['headline_1']});
    const run = pipeline(edition, analysis);
    assert.equal(run.data._verification.status, 'PASS');
    assert.equal(run.payload.analysis.interpretation, 'Equities advanced. Breadth stayed narrow.');
    assert.equal(run.payload.news.length, 1, 'the headline itself stays on the dashboard');
    // Another claim still cites the headline, so the reader can still follow the sentence.
    analysis.claims[1] = {...analysis.claims[1], basedOn: ['headline_1']};
    assert.equal(pipeline(edition, analysis).payload.analysis.interpretation, analysis.interpretation);
  });

  test(`${edition}: the brief names the section as an AI view that is checked`, () => {
    const {message} = pipeline(edition, bullish(edition));
    assert.ok(message.includes('📍 <b>AI SHORT-TERM VIEW</b> · <i>checked against the next session</i>'));
    assert.doesNotMatch(message, /SHORT-TERM READ|graded daily|never predicted/);
  });
}

test('every prompt carries the rule, and the page uses the same label as the brief', () => {
  const workflow = JSON.parse(read('MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json'));
  for (const name of ['Basic LLM Chain', 'China Market LLM Chain', 'Groq Analyst', 'Groq Analyst1']) {
    assert.ok(workflow.nodes.find(node => node.name === name).parameters.text.includes(
      'Describe only what the dated evidence shows. Omit any statement that predicts or implies the next price move, even when phrased as a possibility.'), name);
  }
  const page = read('docs/index.html');
  assert.match(page, /AI short-term view<\/h2>/);
  assert.match(page, /ai-chip">checked against the next session</);
  assert.doesNotMatch(page, /short-term read|graded daily|Nothing is predicted/i);
});
