// What official publishers released since the last brief (W77), in place of a news feed. The US publishers write in
// English, so the brief quotes their own sentence. China's statistics bureau writes in Chinese, so a fixed English
// sentence carries its figure. No AI model takes part.
// A release is shown once, in the first brief that finds it. The published dashboard file lists what earlier briefs
// have shown, so a release that came late, or whose publisher could not be read that day, still appears in the next
// brief, under its own date.
const MP_RELEASES = (function () {
  const DAY = 86400000, PLACES = 3;
  // How far back a release still counts, and how long it is remembered: longer than a month, so that a day without
  // the CPI does not make last month's look new.
  const REACH = 10 * DAY, MEMORY = 45 * DAY;
  const PUBLISHED = 'https://creator35lwb-web.github.io/MoatPillar/data/';
  const BUREAU = 'National Bureau of Statistics';
  const known = value => value !== undefined && value !== null && value !== '' && value !== 'N/A';

  // Tags are removed in one scan, so a hostile page cannot slow the run.
  function plain(html) {
    let out = '', inTag = false;
    for (const ch of String(html ?? '')) {
      if (ch === '<') { inTag = true; out += ' '; }
      else if (ch === '>') inTag = false;
      else if (!inTag) out += ch;
    }
    return out.replaceAll(/&#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
      .replaceAll('&nbsp;', ' ').replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll(/\s+/g, ' ').trim();
  }

  // ---- The US publishers ----
  const FEEDS = {
    'Federal Reserve': 'https://www.federalreserve.gov/feeds/press_monetary.xml',
    BEA: 'https://apps.bea.gov/rss/rss.xml',
    'Census Bureau': 'https://www.census.gov/economic-indicators/indicator.xml',
  };
  // Which releases count, by the publisher's own title. When more than three are new, the earlier rows are shown.
  const US_SERIES = [
    {name: 'Fed policy decision', publisher: 'Federal Reserve', title: /^Federal Reserve issues FOMC statement/,
      page: /decided to ((?:maintain|raise|lower) the target range for the federal funds rate [^.]{5,120} percent)/,
      sentence: decision => 'The Federal Open Market Committee decided to ' + decision + '.'},
    // The labour department refuses automated readers. Its two main figures reach the brief's economy line through
    // FRED: a new month there is a new release. The card repeats no figure, because the line's CPI rate is our own sum.
    {name: 'Consumer prices (CPI)', publisher: 'BLS', fact: 'cpiValue', month: 'cpiYear', fred: 'CPIAUCSL', url: 'https://www.bls.gov/news.release/cpi.nr0.htm'},
    {name: 'Unemployment', publisher: 'BLS', fact: 'unemploymentValue', month: 'unemploymentYear', fred: 'UNRATE', url: 'https://www.bls.gov/news.release/empsit.nr0.htm'},
    {name: 'GDP', publisher: 'BEA', title: /^(?:GDP|Gross Domestic Product)\b.* Estimate\)/},
    {name: 'Personal income and spending', publisher: 'BEA', title: /^Personal Income and Outlays/,
      also: /personal consumption expenditures \(PCE\) (?:in|de)creased (?:less than )?\$[\d.,]+ [a-z]+ \([^)]*\)/},
    {name: 'Retail sales', publisher: 'Census Bureau', title: /^Advance Monthly Sales for Retail/},
    {name: 'Trade in goods and services', publisher: 'Census Bureau', title: /^U\.S\. International Trade in Goods and Services/},
    {name: 'Durable goods orders', publisher: 'Census Bureau', title: /^Advance Monthly Manufacturers/},
    {name: 'Housing starts', publisher: 'Census Bureau', title: /^New Residential Construction/},
    {name: 'New home sales', publisher: 'Census Bureau', title: /^New Home Sales/},
    {name: 'Trade in goods, advance figure', publisher: 'Census Bureau', title: /^Advance U\.S\. International Trade in Goods/},
    {name: 'Fed meeting minutes', publisher: 'Federal Reserve', title: /^Minutes of the Federal Open Market Committee/},
  ];

  function feedItems(xml) {
    if (typeof xml !== 'string' || !/<rss[\s>]/i.test(xml)) throw new Error('the answer is not a feed');
    const tag = (block, name) => (block.split('<' + name + '>')[1] ?? '').split('</' + name + '>')[0].replace('<![CDATA[', '').replace(']]>', '').trim();
    return xml.split(/<item[\s>]/).slice(1).map(block => ({title: plain(tag(block, 'title')), link: tag(block, 'link'),
      description: tag(block, 'description'), published: tag(block, 'pubDate')}));
  }

  // The publisher's words. The Census Bureau's summary ends where its table begins. The BEA's first sentence is kept
  // without a quarter's list of months and its closing "according to … released today by …"; "U.S." does not end it.
  function quote(item, series) {
    if (series.publisher === 'Federal Reserve') return item.title + '.';
    const summary = plain(item.description.replace(/^<p>/, '').split(/<p>|<\/p>/)[0]).replaceAll(/[*°]/g, '');
    if (series.publisher === 'Census Bureau') return summary;
    const sentence = summary.split(/(?<!U\.S)\. /)[0].replace(/\.$/, '').replace(/ \(\w+, \w+, and \w+\)/, '')
      .replace(/,? according to (?:the (\w+ estimate)|\w+) released today by .*$/, (_, estimate) => (estimate ? ' (' + estimate + ')' : ''));
    const more = series.also?.exec(plain(item.description))?.[0];
    return sentence + (more ? '; ' + more : '') + '.';
  }

  function feedEvents(publisher, xml) {
    const events = [];
    for (const item of feedItems(xml)) {
      const series = US_SERIES.find(row => row.publisher === publisher && row.title?.test(item.title));
      // A time counts only with its own zone: "8:30" alone could be New York's or Beijing's.
      const at = / (?:GMT|E[SD]T|[+-]\d{4})$/.test(item.published) ? Date.parse(item.published) : Number.NaN;
      if (!series || Number.isNaN(at)) continue;
      const published = new Date(at).toISOString();
      // The BEA's title names the period and the estimate; the Census Bureau's table starts with its month.
      const period = {BEA: item.title, 'Census Bureau': /<br>([^:<]+):/.exec(item.description)?.[1]}[publisher] ?? published.slice(0, 10);
      events.push({key: series.name + '|' + period, series, published, text: quote(item, series),
        url: /^https?:/.test(item.link) ? item.link : 'https://' + item.link});
    }
    return events;
  }

  // FRED writes "2026-12-10 08:03:12-06". Anything else is refused: JavaScript reads a date into almost any text, and
  // no card goes out with a wrong one.
  function fredTime(stamp) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}$/.test(stamp)) throw new Error('its release cannot be dated');
    return new Date(stamp.replace(' ', 'T') + ':00').toISOString();
  }

  // A release of the labour department is new when its month is not the one earlier briefs had: in their list of
  // releases or, before there was one, in their economy line. FRED updates the series on the day of the release, and
  // that time dates the card.
  async function laborEvent(series, {brief, previous, updated, today}) {
    const month = brief[series.month], keyOf = value => series.name + '|' + value, key = keyOf(month);
    if (!previous || !known(brief[series.fact]) || !known(month)) throw new Error('its month cannot be compared with the last brief');
    const seen = previous.newsCoverage?.seen ?? {};
    const remembered = Object.keys(seen).filter(name => name.startsWith(keyOf('')));
    const line = (previous.economic ?? []).find(row => row?.factKey === series.fact)?.period;
    const earlier = remembered.length ? remembered : [keyOf(known(line) ? line : month)];
    const isNew = !earlier.includes(key) || seen[key] === today;
    const published = isNew ? fredTime(await updated(series.fred)) : null;
    return {key, series, published, url: series.url, text: series.name + ': the ' + month + ' figure is out, shown under Economy.'};
  }

  async function gatherUs({text, fail, ...rest}) {
    const events = [], unread = new Set();
    const collect = async (publisher, read, label = publisher) => {
      try { events.push(...await read()); } catch (e) { unread.add(publisher); fail(label, e); }
    };
    for (const [publisher, url] of Object.entries(FEEDS)) await collect(publisher, async () => feedEvents(publisher, await text(url)));
    // One by one: a figure that is missing today does not hide the other's release.
    for (const series of US_SERIES.filter(row => row.fact)) {
      await collect(series.publisher, async () => [await laborEvent(series, rest)], series.publisher + ' ' + series.name);
    }
    return {events, unread: [...unread], read: unread.size <= Object.keys(FEEDS).length};
  }

  // ---- China's statistics bureau ----
  // Its titles name the period, the statistic and mostly the change ("2026年1—11月份全国规模以上工业企业利润增长14.8%").
  // Otherwise the figure stands on the release's own page, after the words in `page`. The CPI, PPI and PMI are the
  // brief's own monthly figures, used only for the month the title names.
  const CN_SERIES = [
    // The bureau's quarterly report on the economy; an index of the economy's new drivers has a similar title.
    {name: 'GDP', title: /^(?:国民)?经济(?!.*指数)/, quarterly: true, page: '初步核算'},
    {name: 'Consumer prices (CPI)', plural: true, title: /^居民消费价格/, monthly: brief => [brief.cpiValue, brief.cpiYear]},
    {name: 'Factory-gate prices (PPI)', plural: true, title: /^工业生产者出厂价格/, monthly: brief => [brief.ppiValue, brief.ppiMonth]},
    {name: 'Manufacturing PMI', title: /^中国采购经理指数/, monthly: brief => [brief.pmiValue, brief.pmiMonth],
      sentence: (value, period, brief) => 'The manufacturing PMI was ' + value + ' in ' + period
        + (known(brief.pmiNonMfg) ? ', the non-manufacturing index ' + brief.pmiNonMfg : '') + '. Above 50 means growth on the month before.'},
    {name: 'Industrial output', title: /^规模以上工业增加值/, change: '工业增加值'},
    {name: 'Retail sales', plural: true, title: /^社会消费品零售总额/, change: '零售总额'},
    {name: 'Fixed-asset investment', title: /^全国固定资产投资/, change: '固定资产投资', page: '固定资产投资（不含农户）'},
    {name: 'Profits at larger industrial firms', plural: true, title: /^全国规模以上工业企业利润/, change: '利润'},
    {name: 'Property development investment', title: /^全国房地产市场基本情况/, page: '房地产开发投资'},
    {name: 'Industrial capacity use', title: /^全国规模以上工业产能利用率/, share: /率为(\d+(?:\.\d+)?)%/},
    {name: 'Home prices in 70 cities', title: /^\d+个大中城市商品住宅销售价格/, silent: true},
  ];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const QUARTERS = {一季度: 'the first quarter', 二季度: 'the second quarter', 三季度: 'the third quarter', 四季度: 'the fourth quarter',
    上半年: 'the first half', 前三季度: 'the first three quarters'};

  // "2026年1—11月份…" is January–November 2026, and `rest` is what follows. A title without a year ("11月份国民经济…")
  // is about the year it was published in.
  function chinaPeriod(title, published) {
    const [, stated, rest] = /^(?:(\d{4})年)?(.*)$/.exec(title);
    const year = stated ?? published.slice(0, 4);
    const quarter = Object.keys(QUARTERS).find(words => rest.startsWith(words));
    if (quarter) return {period: QUARTERS[quarter] + ' of ' + year, rest: rest.slice(quarter.length), quarterly: true};
    const [months, first, last] = /^(?:(\d{1,2})[—－–-])?(\d{1,2})月份?/.exec(rest) ?? [];
    if (!months) return {period: year, rest, quarterly: !!stated};
    const name = month => MONTHS[Number(month) - 1];
    return {period: (first ? name(first) + '–' : '') + name(last) + ' ' + year, rest: rest.slice(months.length), quarterly: false};
  }

  // The change on a year earlier that follows `subject` within one sentence, spaces removed, or null.
  function chinaChange(text, subject) {
    const start = text.indexOf(subject);
    if (start < 0) return null;
    const [, direction, value] = /^[^。；]{0,60}?(增长|上涨|下降)(\d+(?:\.\d+)?)%/.exec(text.slice(start + subject.length)) ?? [];
    if (value === undefined) return null;
    return direction === '下降' ? -Number(value) : Number(value);
  }
  function changeSentence({name, plural}, change, period) {
    const direction = change > 0 ? ' rose ' : ' fell ';
    const flat = plural ? ' were unchanged' : ' was unchanged';
    return name + (change === 0 ? flat : direction + Math.abs(change).toFixed(1) + '%') + ' from a year earlier in ' + period + '.';
  }

  // The sentence as far as the title and the brief's own figures allow; null when the release page is needed.
  function chinaText(series, title, period, brief) {
    if (series.silent) return series.name + ', ' + period + ': released.';
    if (series.share) {
      const share = series.share.exec(title)?.[1];
      return share ? 'Industrial firms used ' + share + '% of their capacity in ' + period + '.' : null;
    }
    if (!series.monthly) {
      const change = series.change ? chinaChange(title, series.change) : null;
      return change === null ? null : changeSentence(series, change, period);
    }
    const [value, month] = series.monthly(brief);
    if (!known(value) || month !== period.slice(0, 3) + period.slice(-5)) return null;
    return series.sentence ? series.sentence(value, period, brief) : changeSentence(series, Number.parseFloat(value), period);
  }

  function chinaEvents(listing, brief) {
    const events = [];
    for (const {url, title, date} of listing.filter(row => row.date)) {
      const {period, rest, quarterly} = chinaPeriod(title, date);
      const series = CN_SERIES.find(row => row.title.test(rest) && (!row.quarterly || quarterly));
      if (series) events.push({key: series.name + '|' + period, series, period, published: date, url, text: chinaText(series, rest, period, brief)});
    }
    return events;
  }
  // The China fetch has read the bureau's list already; an empty one could not be read.
  const gatherChina = ({listing, brief}) => ({events: chinaEvents(listing, brief), unread: listing.length ? [] : [BUREAU], read: listing.length > 0});

  const EDITIONS = {
    US: {file: 'latest-us.json', zone: 'America/New_York', order: US_SERIES, gatherEvents: gatherUs, benchmarkTime: 'sp500MarketTime', gap: () => DAY},
    // Monday's brief follows Friday's.
    CN: {file: 'latest-cn.json', zone: 'Asia/Shanghai', order: CN_SERIES, gatherEvents: gatherChina, benchmarkTime: 'csi300MarketTime',
      gap: now => (new Date(now).getUTCDay() === 1 ? 3 * DAY : DAY)},
  };

  // ---- What is new ----
  // The date of a brief is its date in Malaysia. The bureau's list gives a release its day; its main ones are out by
  // 10:00 in Beijing.
  const briefDate = time => new Date(time + DAY / 3).toISOString().slice(0, 10);
  const timeOf = ({published}) => Date.parse(published.length === 10 ? published + 'T10:00:00+08:00' : published);

  // `seen` maps each release to the date of the brief that showed it first. A second run on that date shows it again.
  // Without a list (before the first brief of this kind, or after one whose news step broke) it starts from the time
  // of the last brief, so that nothing is repeated.
  // Two notes keep a card from being misread: a release the last brief should have had, and one that came after the
  // close this brief reports, which cannot have moved those prices.
  function choose(events, {order, previous, now, gap, close}) {
    const today = briefDate(now), listed = previous?.newsCoverage?.seen ?? {};
    const state = Object.keys(listed).length ? listed : null;
    const last = Date.parse(previous?.generatedAt) || now - gap;
    // The lists run from the newest down, so of two entries for one release the first stands.
    const current = events.filter((event, i) => events.findIndex(other => other.key === event.key) === i)
      .filter(event => event.published === null || (timeOf(event) > now - REACH && timeOf(event) <= now));
    const isNew = event => {
      if (event.published === null) return false;
      return known(state?.[event.key]) ? state[event.key] === today : !!state || timeOf(event) > last;
    };
    const fresh = current.filter(isNew).sort((a, b) => order.indexOf(a.series) - order.indexOf(b.series));
    const seen = Object.fromEntries(Object.entries(state ?? {}).filter(([, date]) => Date.parse(date) > now - MEMORY));
    for (const event of fresh) {
      if (timeOf(event) <= last && !known(state?.[event.key])) event.note = ' (missed by the last brief)';
      else event.note = timeOf(event) > close ? ' (after the close shown)' : '';
    }
    for (const event of current) seen[event.key] = fresh.includes(event) ? today : seen[event.key] ?? briefDate(last);
    return {fresh, seen};
  }

  // The figure that stands on the release's own page only. Without it the release is still named, and says so.
  async function complete(event, {text, fail, hasTime}) {
    const {series} = event;
    if (series.page && (event.text === null || series.sentence) && hasTime()) {
      try {
        const page = plain(await text(event.url));
        const found = series.sentence ? series.page.exec(page)?.[1] ?? null : chinaChange(page.replaceAll(' ', ''), series.page);
        if (found === null) throw new Error('the figure was not found in the release');
        event.text = series.sentence ? series.sentence(found) : changeSentence(series, found, event.period);
      } catch (e) { fail(series.name + ' release', e); }
    }
    event.text ??= series.name + ', ' + event.period + ': released. Its figure could not be read for this brief.';
  }

  // What the AI reads on a day without releases. An analysis that cites a release that is not there is withheld whole.
  const nothingToCite = read => 'None: ' + (read ? 'no main official release was found since the last brief' : 'the official publishers could not be read')
    + '. There is no headline key to cite today.';

  // `request` reads an address, `updated` the time FRED last updated a series, `fail` records a source that could not
  // be read, `hasTime` guards the run's budget. `listing` holds the bureau's newest releases.
  async function gather(edition, {request, updated, fail, hasTime, now, brief, listing = []}) {
    const {file, zone, order, gatherEvents, benchmarkTime, gap} = EDITIONS[edition];
    const text = url => request({method: 'GET', url, timeout: 20000, json: false});
    let previous = null;
    try { previous = JSON.parse(await text(PUBLISHED + file)); } catch (e) { fail('Last published brief', e); }
    const {events, unread, read} = await gatherEvents({text, fail, brief, previous, updated, listing, today: briefDate(now)});
    const {fresh, seen} = choose(events, {order, previous, now, gap: gap(now), close: known(brief[benchmarkTime]) ? brief[benchmarkTime] * 1000 : Number.NaN});
    const cards = fresh.slice(0, PLACES);
    for (const event of cards) await complete(event, {text, fail, hasTime});
    const day = event => new Date(timeOf(event)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: zone});
    const releases = cards.map(event => ({name: event.series.name, publisher: event.series.publisher ?? BUREAU, published: event.published,
      from: (event.series.publisher ?? BUREAU) + ', ' + day(event) + event.note}));
    return {
      headlinesList: cards.map(event => event.text), headlinesLinks: cards.map(event => event.url), headlinesCount: cards.length,
      headlines: cards.map((event, i) => (i + 1) + '. ' + releases[i].from + ': ' + event.text).join('\n') || nothingToCite(read),
      releases, releasesAlso: fresh.slice(PLACES).map(event => ({name: event.series.name, url: event.url})),
      releasesRead: {read, unread, seen},
    };
  }

  return {gather, choose, feedEvents, chinaEvents, chinaPeriod};
})();
