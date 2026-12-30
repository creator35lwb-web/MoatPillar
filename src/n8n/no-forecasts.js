// Sentences that say where prices go next (2026-12-28). The brief describes what the dated evidence shows and
// never forecasts, also not as a possibility. "…the near term environment is supportive of continued modest upside"
// closed the paragraph of the US brief of 2026-12-25. The prompts ask the models to omit such statements; this rule
// leaves out the ones that come back anyway.
//
// It looks for the shape of a forecast, not for a list of verbs: a price the brief quotes, followed by "may", "should",
// "likely to" and the like; something else that could lift or hurt such a price; and set phrases ("limited upside",
// "due for a correction"). "The index rose in the latest session", "little room for error" and "inflation is expected
// to ease" all stay: they describe, or they are not about prices. "The market will close at noon" is a schedule and
// stays; "stocks may close at record highs" goes. The rule was checked on the 149 commentaries published from July to
// December 2026, on the cases of the independent reviews of 2026-12-28 and 2026-12-29 and on sentences written for the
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
  const within = count => String.raw`(?:(?!(?:as|while|because|after|amid|over|on|since|that|whether|and|but|if|when|where|which|investors?|traders?|participants|analysts?|strategists?|economists?|brokers?|funds?|buyers?|sellers?|officials|regulators|policymakers)\b)[\w'-]+\s+){0,${count}}`;

  const ONE = any('market', 'index', 'benchmark', 'composite', 'gauge', 'rally', 'rebound');
  const MANY = any('markets', 'equities', 'stocks', 'shares', 'indexes', 'indices', 'benchmarks', 'bourses', 'prices', 'futures', 'chipmakers', 'blue chips', 'names');
  const MARKET = any(ONE, MANY, 'equity', 'stock', 'share', 'price', 'rallies', 'rebounds', 'chipmaker', 'upside', 'downside');
  // What the brief prints a price for, and the default watchlists, in the short forms a model writes: a commentary that
  // holds a digit is withheld before this rule, so it says "the S&P" and "the CSI", never "S&P 500".
  const INSTRUMENT = any('s&p(?! global| ratings)', 'dow(?: jones)?', 'nasdaq', 'wall street', 'csi', '(?:szse|shenzhen) component', 'hang seng',
    'gold', 'bullion', '(?:precious|base|industrial) metals?', 'commodities', 'oil', 'crude', 'wti', 'brent', 'dollar', 'greenback', 'usd/cny', 'yuan', 'renminbi',
    'bitcoin', 'ether', 'crypto(?:currenc(?:y|ies))?', 'vix', 'volatility', 'yields?', 'treasuries', 'bonds',
    'alphabet', 'google', 'alibaba', 'adobe', 'sofi', 'asml', 'moutai', 'catl', 'byd', 'tencent');
  const TURN = any('pullbacks?', 'corrections?', 'sell-?offs?', 'bounce', 'breakout', 'downturns?', 'crash');
  const SWING = any(TURN, 'upside', 'downside', 'gains?', 'loss(?:es)?', 'advances?', 'declines?', 'drops?', 'falls?', 'rall(?:y|ies)', 'rebounds?', 'recover(?:y|ies)');
  const TREND = any(SWING, 'weakness', 'strength', 'momentum', 'pressure', 'volatility', 'turbulence');
  const VERB = any('rise', 'fall', 'climb', 'drop', 'drift', 'rebound', 'recover', 'correct', 'rally', 'bounce', 'turn', 'reverse', 'ease', 'gain', 'slip', 'slide', 'sink', 'soar',
    'surge', 'weaken', 'strengthen', 'firm', 'advance', 'decline', 'retreat', 'pull back', 'move', 'head', 'trade', 'end', 'finish');
  const MORE = any('continued', 'further', 'additional', 'more', 'another', 'deeper', 'steeper');

  const MODAL = any('will', "won't", 'would', 'could', 'may', 'might', 'should', '(?:(?:is|are) going|likely|unlikely|expected|set|poised|bound|ready|primed|about|destined|stands?|threatens?|on (?:track|course)) to',
    String.raw`due to(?=\s+${VERB}\b)`);
  // After those words: opening hours, a reading of what already happened, or an effect on the economy.
  const ECONOMY = any('inflation', 'deflation', 'growth', 'costs', 'exports?', 'imports?', 'earnings', 'profits', 'demand', 'spending', 'consumption', 'budgets', 'rates', 'policy', 'economy',
    'sales', 'output', 'activity', 'wages', 'hiring', 'confidence', 'orders', 'lending');
  // "The market will close at noon" is a schedule. "Stocks may close at record highs" and "…open on a weaker footing" say where the price goes.
  const LEVEL = any(String.raw`at\b(?! (?:noon|midday|midnight|(?:the|its) (?:usual|normal|regular|weekend|start|end)))`, 'highs?', 'lows?', 'higher', 'lower', 'highest', 'lowest', 'peaks?', 'troughs?', 'records?',
    'above', 'below', 'near', 'up', 'down', 'out', 'green', 'red', 'strong(?:er|ly)?', 'weak(?:er|ly)?', 'firm(?:er|ly)?', 'soft(?:er)?', 'flat', 'mixed', 'steady', 'little changed', 'unchanged', 'footing', 'note',
    'gains?', 'loss(?:es)?', 'climb', 'rally', 'rebound', 'advance', 'decline', 'slide', 'selling', 'buying');
  const SAME_THOUGHT = String.raw`(?:(?!(?:as|while|because|after|before|ahead|since|when|if|but|which)\b)[\w'-]+\s+){0,8}`;
  const HOURS = String.raw`(?:(?:re)?open|close(?! (?:the|that|this|its) gap)|resume (?:trading|dealing)|be (?:closed|shut|open))\b(?!\s+${SAME_THOUGHT}${LEVEL}\b)`;
  // "May signal that turnover was thin" reads the past. "May signal a rebound" does not, nor does "look to recover".
  const AHEAD = String.raw`\s+${within(3)}${any(TURN, 'upside', 'downside', 'gains', 'losses', 'advances?', 'declines?', 'drops?', 'rall(?:y|ies)', 'rebounds?', 'recover(?:y|ies)', 'reversal', 'turning point')}\b(?!\s+(?:protection|risks?|momentum|pressure))`;
  // "May have slipped on thin turnover" is past. "May have bottomed" and "may have further to fall" are not.
  const PAST = String.raw`(?:already\b|have\s+(?:\w+ly\s+)?(?!(?:bottomed|peaked|topped|turned|stabili[sz]ed)\b)(?:been|already|\w+ed|risen|fallen|come|gone|led|held|lost|kept|taken|made|driven))`;
  const NOT_A_MOVE = any(HOURS, PAST, 'reflect', 'explain', 'represent', 'mask', 'overstate', 'understate', 'differ',
    String.raw`(?:indicate|suggest|signal|mean(?!-)|appear|seem|look(?! to\b)|offer|present|provide)\b(?!${AHEAD})`,
    'be (?:linked|related|tied|attributed|explained|revised|published|released|viewed|seen|read|compared|weighed|judged|measured|treated|used|described|called|confused|mistaken for|a reflection|a result|wrong|right|mistaken|irrational|mispriced|(?:over|under)valued|cheap|expensive|rich|stretched)',
    String.raw`be a sign\b(?!${AHEAD})`, String.raw`be due to\b(?!\s+${VERB}\b)`,
    // "Oil could push inflation higher" is about inflation. "Stocks may follow earnings higher" is not.
    String.raw`(?!(?:follow|track|trail|mirror|shadow|outpace|outrun|lag|match|chase)\b)(?:weigh on|\w+)\s+(?:the |consumer |import |local )?${ECONOMY}`,
    String.raw`\w+\s+(?:the |a |an |its |their |your )?(?:\w+ )?margins? of safety`);
  const LIFTS = any('lift', 'buoy', 'boost', 'support', 'underpin', 'stabili[sz]e', 'help', 'benefit', 'send', 'keep', 'carry', 'drive', 'weigh on', 'pressure', 'push', 'pull',
    'drag', 'hurt', 'hit', 'dent', 'weaken', 'strengthen', 'undermine', 'sustain', 'extend', 'lead to', 'trigger', 'spark', 'prompt', 'bring', 'fuel', 'cap', 'limit', 'knock', 'shake', 'rattle', 'jolt', 'roil', 'unsettle', 'sink', 'depress', 'squeeze', 'propel');

  const ABOUT_THE_MARKET = say(String.raw`${any(MARKET, INSTRUMENT)}\b`);
  // From the price to the verb: a few words ("the market's climb"), or an aside ("Stocks, however,", "The S&P (and the Dow)").
  const THEN = String.raw`(?:'s?)?(?:\s+${within(5)}(?:and\s+)?|\s*(?:,|\(| -)\s?[^,()]{1,80}(?:,|\)| -)\s+(?:\w+ly\s+|also\s+|still\s+|then\s+)?)`;
  const NOT_YET = String.raw`(?!(?:\w+ly |also |well |not |never |always |simply )?${NOT_A_MOVE}\b)`;
  // The move itself: "the decline may continue". A decline in exports is set aside below.
  const MOVE = any('climb', 'slide', 'slump', 'dip', 'decline', 'uptrend', 'downtrend', 'upswing', 'downswing', '(?:losing|winning) streak', 'momentum', 'selling(?: pressure)?', 'buying(?: pressure| interest)?', 'bulls', 'bears');
  // These name the price themselves.
  const FORECASTS = [
    // "the dollar may fall", "stocks are likely to end the week lower", "a deeper correction may follow"
    String.raw`${any(MARKET, INSTRUMENT, TURN, 'advance', 'gains', 'losses')}${THEN}${MODAL}\s+${NOT_YET}`,
    // Not "momentum may be waning", which reads the present.
    String.raw`${MOVE}${THEN}${MODAL}\s+(?!be \w+ing\b)${NOT_YET}`,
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
    String.raw`(?:suggest|signal|indicat|impl|point|support|favou?r|hint|foreshadow|herald|preced|expects?\b|expecting\b)\w*\s+${upTo(3)}${MORE},?\s+${upTo(2)}${TREND}\b(?!\s+(?:since|(?:over|in|during) the (?:past|last|latest)|from the (?:previous|prior|last)))`,
    // "futures point to a weaker open", "supports higher share prices"
    String.raw`(?:suggest|signal|indicat|point|hint|support|favou?r|expects?\b|expecting\b)\w*\s+${upTo(3)}(?:higher|lower|weaker|stronger|softer|firmer)\s+${upTo(2)}(?:open|opening|start|${MANY})\b`,
    // "room for gains", "due for a correction", "vulnerable to a deeper pullback", "open to further losses"
    String.raw`(?:room|scope|set|poised|primed|positioned|ready|headed|bound|due|ripe|brac(?:e|ed|ing))\s+for\s+${upTo(4)}(?:${TREND}|higher|lower|stronger|weaker)\b`,
    String.raw`(?:vulnerable|prone|exposed|open)\s+to\s+${upTo(4)}${SWING}\b`, String.raw`prospects?\s+(?:of|for)\s+${upTo(4)}${SWING}\b`,
    // "further gains are likely", "a correction looks overdue", "a pullback cannot be ruled out"
    String.raw`${TREND}\s+${upTo(3)}(?:is|are|looks?|seems?|remains?|appears?)\s+${upTo(1)}(?:likely|possible|probable|expected|due|coming|imminent|overdue|inevitable|at hand|around the corner|in store|near(?=[.,;]|$))\b`,
    // "the upside looks capped", "risks are tilted to the downside", "the odds of a pullback"; not "downside risk remains significant"
    String.raw`(?:upside|downside)\s+${upTo(3)}(?:is|are|looks?|seems?|remains?|appears?)\s+${upTo(1)}(?:limited|capped|likely|possible|contained|constrained)\b`,
    String.raw`(?:risks?|bias|balance|odds|skew(?:ed)?|tilt(?:ed)?)\s+${upTo(6)}(?:to|towards?)\s+the\s+(?:upside|downside)\b`,
    String.raw`(?:(?:chances?|odds|likelihood|probability)\s+of|risks?\s+of\s+(?:a|an|another|further|more|deeper))\s+${upTo(3)}${any(TURN, 'declines?', 'drops?', 'rall(?:y|ies)', 'rebounds?', 'recover(?:y|ies)', 'gains', 'losses', 'falls?')}\b`,
    // "sets the stage for a rebound", "headed higher", "the worst may be over", "a bottom may be forming"
    String.raw`(?:stage|scene|way|door)\s+(?:for|to)\s+${upTo(4)}(?:${TREND}|higher|lower)\b`, String.raw`(?:is|are|looks?|seems?|appears?)\s+(?:headed|heading|going)\s+(?:higher|lower|up|down|for)\b`,
    String.raw`worst\s+${upTo(3)}(?:over|behind)\b`, String.raw`bottom\s+(?:is|looks|appears|seems|(?:may|might|could) be)\s+${upTo(1)}(?:in|near|forming|close)\b`, 'yet to (?:run its course|bottom|peak)',
    String.raw`${SWING}\s+${upTo(3)}(?:is|are|looks?|seems?)\s+(?:not|far from|nearly|almost|hardly)\s+(?:yet\s+)?(?:over|done|finished)\b`,
    // "the move may signal a rebound in stocks", "tends to precede further strength"
    String.raw`(?:${MODAL}|tends? to)\s+(?:signal|indicate|suggest|mean|mark|herald|foreshadow|precede)\b${AHEAD}`,
    "(?:cannot|can't|can not) be (?:ruled out|excluded)",
    // "gains tomorrow", "more losses ahead"; not "gains ahead of the holiday" or "next week's data"
    String.raw`(?:higher|lower|volatility|turbulence|${TREND})\s+${upTo(1)}(?:tomorrow|ahead(?!\s+of)|next (?:session|week|month|year)(?!')|in the (?:coming|next)|by year[- ]end)\b`,
    String.raw`(?:sessions|days|weeks|months)\s+(?:to come|ahead)\b`, 'going forward', 'from here', 'next (?:move|leg)', 'bodes? (?:well|ill|poorly)', 'path of least resistance', 'on the verge of', 'floor under',
    '(?:further|room|scope) to (?:run|go|rise|climb|fall|drop|gain)',
    // "the outlook for equities is bright"
    String.raw`outlook for\s+${upTo(3)}(?:markets?|equities|stocks|shares|prices|benchmarks?|indices|indexes)\b`,
  ].map(say);

  // The economy is not a price the brief quotes: these are set aside before a sentence is read.
  const SETBACK = any(TREND, 'climb', 'slides?', 'slumps?', 'dips?', 'pressures');
  const NOT_THE_MARKET = [
    '(?:consumer|producer|factory-gate|import|export|house|housing|home|food) prices?(?: index)?', 'price pressures?', 'composite pmi',
    '(?:jobs?|labou?r|housing|property) markets?', '(?:inflation|price|factory|activity|sentiment|confidence|growth) gauges?', String.raw`gauges? of (?:[\w'-]+ ){0,2}${ECONOMY}`,
    // "export weakness", "a slump in demand"
    `(?:economic|exports?|imports?|credit|growth|factory|manufacturing|industrial|retail|sales|profits?|earnings|revenue|wages?|consumer|spending|consumption|demand|output|lending|jobs?|labou?r|housing|property) ${SETBACK}`,
    String.raw`${SETBACK} (?:in|of) (?:[\w'-]+ ){0,2}${ECONOMY}`,
    // Opening hours: "trading will resume at noon".
    'trading (?:will|may|should|is (?:set|due|expected) to) (?:resume|restart|reopen|stop|pause)',
  ].map(source => new RegExp(String.raw`\b${source}\b`, 'g'));
  // Lower case throughout, once the month of May can no longer be read as a verb.
  const plain = text => NOT_THE_MARKET.reduce((rest, phrase) => rest.replaceAll(phrase, 'the economy'), text.replaceAll(/[\u2010-\u2015]/g, '-').replaceAll('’', "'").replaceAll(/\bMay\b/g, 'that month')
    .replaceAll(/\s+/g, ' ').toLowerCase().replaceAll("'ll ", ' will '));
  // "Prices rose. They could fall next session." speaks of the prices named before it, unless something else named there could be meant.
  const REFERENTS = [
    {word: /\bthey\b/, market: say(String.raw`${MANY}\b`), other: /\b(?:exports|imports|earnings|profits|sales|wages|jobs|rates|costs|tariffs|officials|policymakers|regulators|investors|traders|analysts|companies|banks)\b/, means: 'stocks'},
    // Not "it may be time to": there "it" stands for nothing.
    {word: /\bit\b(?! \w+ (?:be )?(?:time|that|worth|wise|too|useful|possible|tempting)\b)/, market: say(String.raw`${any(ONE, INSTRUMENT)}\b`), other: /\b(?:inflation|growth|gdp|output|unemployment|demand|spending|activity|economy|policy)\b/, means: 'the market'},
  ];
  const resolve = (text, previous) => {
    const referent = REFERENTS.find(({word, market, other}) => {
      const before = `${previous} ${text.slice(0, Math.max(0, text.search(word)))}`;
      return word.test(text) && market.test(before) && !other.test(before);
    });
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
