// Sentences that say where prices go next (2026-12-28). The brief describes what the dated evidence shows and
// never forecasts, also not as a possibility. "…the near term environment is supportive of continued modest upside"
// closed the paragraph of the US brief of 2026-12-25. The prompts ask the models to omit such statements; this rule
// leaves out the ones that come back anyway.
//
// It looks for the shape of a forecast, not for a list of verbs: a price the brief quotes, followed by "may", "should",
// "likely to" and the like; something else that could lift or hurt such a price; and set phrases ("limited upside",
// "due for a correction"). "The index rose in the latest session", "little room for error" and "inflation is expected
// to ease" all stay: they describe, or they are not about prices. The rule was checked on the 144 commentaries published
// from July to December 2026, on the cases of the independent review of 2026-12-28 and on sentences written for the
// purpose. A forecast worded in a way it doesn't know can still pass.
//
// Text is never reworded. A sentence is kept as written or left out. A claim goes out whole, together with its
// evidence; when what is left no longer carries the short-term view, the commentary is withheld.
const MP_FORECAST = (() => {
  const policy = typeof MP_POLICY === 'undefined' ? require('./analysis-policy.js') : MP_POLICY;
  const any = (...words) => `(?:${words.join('|')})`;
  const say = source => new RegExp(String.raw`\b${source}`);
  const upTo = count => String.raw`(?:[\w'-]+,?\s+){0,${count}}`;
  // The same without a comma or a word that starts another thought or another subject.
  const within = count => String.raw`(?:(?!(?:as|while|because|after|amid|over|on|since|that|whether|and|but|if|when|where|which|investors?|traders?|participants|officials|regulators)\b)[\w'-]+\s+){0,${count}}`;

  const ONE = any('market', 'index', 'benchmark', 'rally', 'rebound');
  const MANY = any('markets', 'equities', 'stocks', 'shares', 'indexes', 'indices', 'benchmarks', 'prices', 'futures', 'chipmakers');
  const MARKET = any(ONE, MANY, 'equity', 'stock', 'share', 'price', 'rallies', 'rebounds', 'chipmaker', 'upside', 'downside');
  // What the brief lists beside the indices, and the default watchlists.
  const INSTRUMENT = any('gold', 'bullion', 'oil', 'crude', 'dollar', 'greenback', 'yuan', 'renminbi', 'bitcoin', 'vix', 'volatility', 'yields?',
    'treasuries', 'nasdaq', 'dow', 'hang seng', 'alphabet', 'google', 'alibaba', 'adobe', 'sofi', 'asml', 'moutai', 'catl', 'byd', 'tencent');
  const TURN = any('pullbacks?', 'corrections?', 'sell-?offs?', 'bounce', 'breakout', 'downturns?', 'crash');
  const SWING = any(TURN, 'upside', 'downside', 'gains?', 'loss(?:es)?', 'advances?', 'declines?', 'drops?', 'falls?', 'rall(?:y|ies)', 'rebounds?', 'recover(?:y|ies)');
  const TREND = any(SWING, 'weakness', 'strength', 'momentum', 'pressure');
  const MORE = any('continued', 'further', 'additional', 'more', 'another', 'deeper', 'steeper');

  const MODAL = any('will', "won't", 'would', 'could', 'may', 'might', 'should', '(?:(?:is|are) going|likely|unlikely|expected|set|poised|bound|ready|primed|stands?|threatens?|on (?:track|course)) to');
  // After those words: a schedule, a reading of what already happened, or an effect on the economy.
  const ECONOMY = any('inflation', 'deflation', 'growth', 'costs', 'exports?', 'imports?', 'earnings', 'profits', 'demand', 'spending', 'consumption', 'budgets', 'rates', 'policy', 'economy');
  const NOT_A_MOVE = any('(?:re)?open (?:on|at|early|late|again)', 'close (?:on|at|early|late|for)', 'resume', 'reopen', 'be (?:closed|shut|open)', 'have (?:been|already)',
    'reflect', 'indicate', 'suggest', 'signal', 'mean', 'explain', 'appear', 'seem', 'look', 'offer', 'present', 'provide', 'represent', 'mask', 'overstate', 'understate', 'differ',
    'be (?:linked|related|tied|attributed|explained|revised|published|released|viewed|seen|read|compared|a sign|a reflection|a result|due to)',
    String.raw`(?:weigh on|\w+)\s+(?:the |consumer |import |local )?${ECONOMY}`);
  const LIFTS = any('lift', 'buoy', 'boost', 'support', 'underpin', 'stabili[sz]e', 'help', 'benefit', 'send', 'keep', 'carry', 'drive', 'weigh on', 'pressure', 'push', 'pull',
    'drag', 'hurt', 'hit', 'dent', 'weaken', 'strengthen', 'undermine', 'sustain', 'extend', 'lead to', 'trigger', 'spark', 'prompt', 'bring', 'fuel', 'cap', 'limit');

  const ABOUT_THE_MARKET = say(String.raw`${MARKET}\b`);
  // These name the price themselves.
  const FORECASTS = [
    // "the dollar may fall", "stocks are likely to end the week lower", "a deeper correction may follow"
    String.raw`${any(MARKET, INSTRUMENT, TURN, 'advance', 'gains', 'losses')}\s+${within(5)}(?:and\s+)?${MODAL}\s+(?!(?:\w+ly |also |well |not |simply )?${NOT_A_MOVE}\b)`,
    // "could stocks fall further?"
    String.raw`(?<=^|[:;?] )(?:will|would|could|might|should)\s+${upTo(1)}${any(MARKET, INSTRUMENT)}\s`,
    // "expect equities to extend their gains", "expects higher prices"
    String.raw`(?:expect|anticipate|predict|forecast|foresee)(?:s|ed|ing)?\s+${within(2)}${any(MARKET, INSTRUMENT)}\s+${within(1)}to\s`,
    // "a truce that is expected to lift stocks", "could push oil higher"
    String.raw`${MODAL}\s+${upTo(2)}${LIFTS}\s+${within(5)}${any(MARKET, INSTRUMENT, SWING, 'traps?')}\b`,
  ].map(say);
  // These need a word about the market in the same sentence.
  const PHRASES = [
    // A disaster that "could impact stocks" names a direction; "topics may impact the market" does not.
    String.raw`(?:crisis|crash|recession|slump|bubble|collapses?)\s+${upTo(6)}${MODAL}\s+(?:impact|affect)\b`,
    // "limited upside", "further downside"; not "downside risk", which describes
    String.raw`(?:limited|little|potential|${MORE})\s+${upTo(2)}(?:upside|downside)\b(?!\s+(?:momentum|pressure|protection|risks?|support|volatility))`,
    // "a potential downturn", "the potential for a correction"
    String.raw`(?:potential|possible|likely|imminent|looming)\s+(?:for\s+)?${upTo(2)}${SWING}\b`,
    // "suggesting continued weakness", "supportive of further gains"; not when the sentence dates it: "continued strength since October"
    String.raw`(?:suggest|signal|indicat|impl|point|support|favou?r|hint|foreshadow|herald)\w*\s+${upTo(3)}${MORE},?\s+${upTo(2)}${TREND}\b(?!\s+(?:since|(?:over|in|during) the (?:past|last|latest)|from the (?:previous|prior|last)))`,
    // "futures point to a weaker open", "supports higher share prices"
    String.raw`(?:suggest|signal|indicat|point|hint|support|favou?r)\w*\s+${upTo(3)}(?:higher|lower|weaker|stronger|softer|firmer)\s+${upTo(2)}(?:open|opening|start|${MANY})\b`,
    // "room for gains", "due for a correction", "vulnerable to a deeper pullback", "open to further losses"
    String.raw`(?:room|scope|set|poised|primed|positioned|ready|headed|bound|due|ripe|brac(?:e|ed|ing))\s+for\s+${upTo(4)}(?:${TREND}|higher|lower|stronger|weaker)\b`,
    String.raw`(?:vulnerable|prone|exposed|open)\s+to\s+${upTo(4)}${SWING}\b`, String.raw`prospects?\s+(?:of|for)\s+${upTo(4)}${SWING}\b`,
    // "further gains are likely", "a correction looks overdue", "a pullback cannot be ruled out"
    String.raw`${TREND}\s+${upTo(3)}(?:is|are|looks?|seems?|remains?|appears?)\s+${upTo(1)}(?:likely|possible|probable|expected|due|coming|imminent|overdue|inevitable)\b`,
    "(?:cannot|can't|can not) be (?:ruled out|excluded)",
    // "gains tomorrow", "more losses ahead"; not "gains ahead of the holiday" or "next week's data"
    String.raw`(?:higher|lower|volatility|turbulence|${TREND})\s+${upTo(1)}(?:tomorrow|ahead(?!\s+of)|next (?:session|week|month|year)(?!')|in the (?:coming|next)|by year[- ]end)\b`,
    String.raw`(?:sessions|days|weeks|months)\s+(?:to come|ahead)\b`, 'going forward', 'next move', 'bodes? (?:well|ill|poorly)', 'path of least resistance', 'on the verge of', 'floor under',
    '(?:further|room|scope) to (?:run|go|rise|climb|fall|drop|gain)',
    // "the outlook for equities is bright"
    String.raw`outlook for\s+${upTo(3)}(?:markets?|equities|stocks|shares|prices|benchmarks?|indices|indexes)\b`,
  ].map(say);

  // The economy is not a price the brief quotes: these are set aside before a sentence is read.
  const NOT_THE_MARKET = [/\b(?:consumer|producer|factory-gate|import|export|house|housing|home|food) prices?(?: index)?\b/g,
    /\bprice pressures?\b/g, /\b(?:jobs?|labou?r|housing|property) (?:markets?|gains|losses)\b/g];
  // Lower case throughout, once the month of May can no longer be read as a verb.
  const plain = text => NOT_THE_MARKET.reduce((rest, phrase) => rest.replaceAll(phrase, 'the economy'), text.replaceAll(/[\u2010-\u2015]/g, '-').replaceAll('’', "'").replaceAll(/\bMay\b/g, 'that month')
    .replaceAll(/\s+/g, ' ').toLowerCase().replaceAll("'ll ", ' will '));
  // "Prices rose. They could fall next session." speaks of the sentence before it, unless that one also holds something else it could mean.
  const REFERENTS = [
    {word: /\bthey\b/, market: say(String.raw`${MANY}\b`), other: /\b(?:exports|imports|earnings|profits|sales|wages|jobs|rates|costs|tariffs)\b/, means: 'stocks'},
    {word: /\bit\b/, market: say(String.raw`${any(ONE, INSTRUMENT)}\b`), other: /\b(?:inflation|growth|gdp|output|unemployment|demand|spending|activity|economy|policy)\b/, means: 'the market'},
  ];
  const resolve = (text, previous) => {
    const referent = REFERENTS.find(({word, market, other}) => word.test(text) && market.test(previous) && !other.test(previous));
    return referent ? text.replace(referent.word, referent.means) : text;
  };
  const predicts = (sentence, previous = '') => {
    if (typeof sentence !== 'string') return false;
    const text = resolve(plain(sentence), plain(previous));
    return FORECASTS.some(pattern => pattern.test(text)) || (ABOUT_THE_MARKET.test(text) && PHRASES.some(pattern => pattern.test(text)));
  };
  const forecasts = claim => policy.sentencesOf(claim.claim).some((sentence, index, all) => predicts(sentence, all[index - 1]));

  // The view needs two claims, as the prompt asks, one of them pointing its way. Neither may the claims that are left
  // speak mostly against a view that they did not speak against before: then the forecast is what carried it.
  const count = (claims, direction) => claims.filter(claim => claim.direction === direction).length;
  const stillStands = (kept, {sentiment, claims}) => {
    if (kept.length < 2) return false;
    if (sentiment === 'Neutral') return true;
    const [pro, con] = sentiment.includes('Bullish') ? ['supports_bullish', 'supports_bearish'] : ['supports_bearish', 'supports_bullish'];
    return count(kept, pro) > 0 && (count(kept, pro) >= count(kept, con) || count(claims, pro) < count(claims, con));
  };

  // Every reading stays in the brief's tables, but a headline is shown there only beside the claim that cites it. Once
  // the last such claim is gone, a sentence about the headlines has nothing left for the reader to follow.
  const citesHeadlines = claims => claims.some(claim => claim.basedOn.some(key => key.startsWith('headline_')));
  const ABOUT_THE_NEWS = /\b(?:headlines?|news|media|coverage|commentary|reports?|reported)\b/i;

  // Same result shape as MP_READER.apply, which runs first.
  function apply(analysis) {
    const claims = analysis.claims.filter(claim => !forecasts(claim));
    const dropped = claims.length !== analysis.claims.length;
    const newsIsGone = dropped && citesHeadlines(analysis.claims) && !citesHeadlines(claims);
    const leaveOut = (sentence, previous) => predicts(sentence, previous) || (newsIsGone && ABOUT_THE_NEWS.test(sentence));
    const interpretation = policy.keepSentences(analysis.interpretation, leaveOut), wisdom = policy.keepSentences(analysis.wisdom, leaveOut);
    const reasonCodes = [];
    if (dropped && !stillStands(claims, analysis)) reasonCodes.push('FORECAST_IN_CLAIM');
    if (!interpretation.text) reasonCodes.push('FORECAST_ONLY_TEXT');
    return {
      reasonCodes,
      notes: dropped || interpretation.trimmed || wisdom.trimmed ? ['FORECAST_TRIMMED'] : [],
      analysis: reasonCodes.length ? null : {...analysis, claims, interpretation: interpretation.text, wisdom: wisdom.text},
    };
  }
  return {predicts, apply};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_FORECAST;
