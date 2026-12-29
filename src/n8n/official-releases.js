// What official publishers released since the last brief (W77): selected statistics and Federal Reserve decisions, in
// place of a news feed. The list is for readers. No AI model sees it, and no reading, grade or ledger entry uses it.
// The US publishers write in English, so the brief quotes their own sentence. China's statistics bureau writes in
// Chinese, so a fixed English sentence carries its figure.
// A release is listed once, in the first brief that finds it. Each published brief carries the record of what earlier
// ones listed, so a release that came late, or whose publisher could not be read that day, still follows under its own
// date. A remark about its time is made only when it is proven, and what could not be read or dated is named.
const MP_RELEASES = (function () {
  const HOUR = 3600000, DAY = 24 * HOUR;
  const REMEMBER = 45 * DAY;   // longer than the month between two releases of one series
  const RERUN = 6 * HOUR;      // a second run this soon after the first lists the same releases again
  const NEW_YORK = 'America/New_York', SHANGHAI = 'Asia/Shanghai';
  const BUREAU = 'National Bureau of Statistics', LABOR = 'BLS (through FRED)';
  // The last published brief: as committed, and the copy the dashboard's website serves.
  const PUBLISHED = ['https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/', 'https://creator35lwb-web.github.io/MoatPillar/data/'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTH = /^[A-Z][a-z]{2} \d{4}$/;   // a month as the brief writes it, "Nov 2026"
  const known = value => value !== undefined && value !== null && value !== '' && value !== 'N/A';
  const iso = time => new Date(time).toISOString();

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

  // ---- When a release came out ----
  // `from` and `until` bound the moment: equal when the publisher gives the time, a day apart when it gives only the
  // day, open when nothing can be read. `day` is the publisher's own.
  const timed = (time, zone) => ({day: new Date(time).toLocaleDateString('sv-SE', {timeZone: zone}), from: time, until: time});
  const dated = day => ({day, from: Date.parse(day + 'T00:00:00+08:00'), until: Date.parse(day + 'T00:00:00+08:00') + DAY});
  const UNDATED = {day: null, from: -Infinity, until: Infinity, undated: true};
  const shortDay = day => MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3) + ' ' + Number(day.slice(8));

  // A feed's time counts only with its own zone: "08:30" alone could be New York's or London's. Without one it still
  // tells an old release from a new one, whatever the zone.
  function feedTime(stamp) {
    const [, clock, zone] = /^(?:\w{3}, )?(\d{1,2} \w{3} \d{4} \d{2}:\d{2}(?::\d{2})?)(?: (GMT|E[SD]T|[+-]\d{4}))?$/.exec(stamp) ?? [];
    const time = clock ? Date.parse(clock + ' ' + (zone ?? 'GMT')) : Number.NaN;
    if (Number.isNaN(time)) return UNDATED;
    return zone ? timed(time, NEW_YORK) : {day: iso(time).slice(0, 10), from: time - 14 * HOUR, until: time + 12 * HOUR, undated: true};
  }

  // FRED writes "2026-12-10 08:03:12-06". Anything else is refused: JavaScript reads a date into almost any text.
  function fredTime(stamp) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}$/.test(stamp)) throw new Error('its release cannot be dated');
    return timed(Date.parse(stamp.replace(' ', 'T') + ':00'), NEW_YORK);
  }

  // One release: its series, the period it is about, when it came out, and its key in the record.
  const release = (series, period, when, rest) => ({series, period, ...when, key: [series.name, when.day, period].filter(Boolean).join('|'), ...rest});

  // ---- The US publishers ----
  const FEEDS = {
    'Federal Reserve': 'https://www.federalreserve.gov/feeds/press_monetary.xml',
    BEA: 'https://apps.bea.gov/rss/rss.xml',
    'Census Bureau': 'https://www.census.gov/economic-indicators/indicator.xml',
  };
  // Which releases count, by the publisher's own title. The list keeps this order.
  const US_SERIES = [
    {name: 'Fed policy decision', publisher: 'Federal Reserve', title: /^Federal Reserve issues FOMC statement/, statement: decision},
    {name: 'Consumer prices (CPI)', publisher: 'BLS', fact: 'cpiValue', month: 'cpiYear', fred: 'CPIAUCNS', url: 'https://www.bls.gov/news.release/cpi.nr0.htm'},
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
    const tag = (block, name) => (block.split('<' + name + '>')[1] ?? '').split('</' + name + '>')[0].replace('<![CDATA[', '').replace(']]>', '').trim();
    return String(xml ?? '').split(/<item[\s>]/).slice(1).map(block => ({title: plain(tag(block, 'title')), link: tag(block, 'link'),
      description: tag(block, 'description'), published: tag(block, 'pubDate')}));
  }

  // The publisher's words, or null. The Census Bureau's summary ends where its table begins. The BEA's first sentence is
  // kept without a quarter's list of months and its closing "according to … released today by …"; "U.S." does not end it.
  function quote(item, series) {
    if (series.publisher === 'Federal Reserve') return item.title + '.';
    const summary = plain(item.description.replace(/^<p>/, '').split(/<p>|<\/p>/)[0]).replaceAll(/[*°]/g, '');
    if (series.publisher === 'Census Bureau' || !summary) return summary || null;
    const sentence = summary.split(/(?<!U\.S)\. /)[0].replace(/\.$/, '').replace(/ \(\w+, \w+, and \w+\)/, '')
      .replace(/,? according to (?:the (\w+ estimate)|\w+) released today by .*$/, (_, estimate) => (estimate ? ' (' + estimate + ')' : ''));
    const more = series.also?.exec(plain(item.description))?.[0];
    return sentence + (more ? '; ' + more : '') + '.';
  }

  // "3rd Quarter 2026, third estimate" from a title of the BEA; the Census Bureau's table starts with its month.
  function feedPeriod(publisher, {title, description}) {
    if (publisher === 'Census Bureau') return /<br>([A-Z][a-z]+ \d{4}):/.exec(description)?.[1] ?? null;
    if (publisher !== 'BEA') return null;
    const [period] = /(?:\w{3,6} Quarter(?: and Year)?|[A-Z][a-z]{2,8}) \d{4}/.exec(title) ?? [];
    const [, estimate] = /\((\w+ Estimate)\)/.exec(title) ?? [];
    return [period, estimate?.toLowerCase()].filter(Boolean).join(', ') || null;
  }

  // The statement's own words. Until its page is read, the release goes by its title.
  function decision(html, event) {
    const [, words] = /decided to ((?:maintain|raise|lower) the target range for the federal funds rate [^.]{5,120} percent)/.exec(plain(html)) ?? [];
    if (!words) throw new Error('the decision was not found in the statement');
    event.text = 'The Federal Open Market Committee decided to ' + words + '.';
  }

  function feedEvents(publisher, xml) {
    const events = [];
    for (const item of feedItems(xml)) {
      const series = US_SERIES.find(row => row.publisher === publisher && row.title?.test(item.title));
      if (series) events.push(release(series, feedPeriod(publisher, item), feedTime(item.published),
        {text: quote(item, series), url: /^https?:/i.test(item.link) ? item.link : 'https://' + item.link}));
    }
    return datable(events);
  }

  // Every one of these lists reaches back for weeks: an answer that names none of the releases, or dates none of them,
  // is no list that was read, and proves no quiet day.
  function datable(events) {
    if (events.every(event => event.undated)) throw new Error('the answer names none of the releases, or dates none');
    return events;
  }

  // The labour department refuses automated readers. Its two main figures reach the brief's economy line through FRED,
  // so a later month than the last one settled is a new release, and FRED's own update dates it. A month is settled
  // once it could be dated: until then the release is named as undated, and tried again in the next brief. The line
  // repeats no figure: the economy line above it carries the one the department published.
  const monthNumber = month => Number(month.slice(-4)) * 12 + MONTHS.findIndex(name => name.startsWith(month.slice(0, 3)));
  async function laborEvents(series, {brief, record, updated, fail, now}) {
    const month = brief[series.month], key = series.name + '|' + month, settled = record.months[series.name];
    if (!known(brief[series.fact]) || !MONTH.test(month)) throw new Error('its figure is missing');
    const listedJustNow = now - Date.parse(record.shown[key]) < RERUN;
    if (settled && monthNumber(month) <= monthNumber(settled) && !listedJustNow) return [];
    let when = UNDATED;
    try { when = fredTime(await updated(series.fred)); } catch (e) { fail('BLS ' + series.name, e); }
    return [release(series, month, when, {key, month, url: series.url, text: series.name + ': the ' + month + ' figure is out, shown under Economy.'})];
  }

  async function readUs({text, ...rest}) {
    const events = [], unread = new Set();
    const collect = async (publisher, read, label = publisher) => {
      try { events.push(...await read()); } catch (e) { unread.add(publisher); rest.fail(label, e); }
    };
    for (const [publisher, url] of Object.entries(FEEDS)) await collect(publisher, async () => feedEvents(publisher, await text(url)));
    // One by one: a figure that is missing today does not hide the other's release.
    for (const series of US_SERIES.filter(row => row.fact)) await collect(LABOR, () => laborEvents(series, rest), 'BLS ' + series.name);
    return {events, unread: [...unread], checked: [...Object.keys(FEEDS), LABOR].filter(name => !unread.has(name))};
  }

  // ---- China's statistics bureau ----
  // Its titles name the period, the statistic and mostly the change ("2026年1—11月份全国规模以上工业企业利润增长14.8%").
  // Otherwise the figure is the brief's own, for the month the title names, or stands in the release's text after the
  // subject in `page`.
  const CN_SERIES = [
    // The bureau's quarterly report on the economy; an index of the economy's new drivers has a similar title.
    {name: 'GDP', title: /^(?:国民)?经济(?!.*指数)/, quarterly: true, page: '初步核算'},
    {name: 'Consumer prices (CPI)', plural: true, title: /^居民消费价格/, monthly: brief => [brief.cpiValue, brief.cpiYear]},
    {name: 'Factory-gate prices (PPI)', plural: true, title: /^工业生产者出厂价格/, monthly: brief => [brief.ppiValue, brief.ppiMonth]},
    {name: 'Manufacturing PMI', title: /^中国采购经理指数/, monthly: brief => [brief.pmiValue, brief.pmiMonth],
      sentence: (value, period, brief) => 'The manufacturing PMI was ' + value + ' in ' + period
        + (known(brief.pmiNonMfg) ? ', the non-manufacturing index ' + brief.pmiNonMfg : '') + '. Above 50 means growth on the month before.'},
    {name: 'Industrial output', title: /^规模以上工业增加值/},
    {name: 'Retail sales', plural: true, title: /^社会消费品零售总额/},
    {name: 'Fixed-asset investment', title: /^全国固定资产投资/, page: '固定资产投资（不含农户）'},
    {name: 'Profits at larger industrial firms', plural: true, title: /^全国规模以上工业企业利润/},
    {name: 'Property development investment', title: /^全国房地产市场基本情况/, page: '房地产开发投资'},
    {name: 'Industrial capacity use', title: /^全国规模以上工业产能利用率/, share: true},
    {name: 'Home prices in 70 cities', title: /^\d+个大中城市商品住宅销售价格/},
  ];
  const QUARTERS = {一季度: 'the first quarter', 二季度: 'the second quarter', 三季度: 'the third quarter', 四季度: 'the fourth quarter',
    上半年: 'the first half', 前三季度: 'the first three quarters'};

  // "2026年1—11月份…" is January–November 2026, and `rest` is what follows. A title without a year ("前三季度经济…") is
  // about the year it was published in.
  function chinaPeriod(title, published) {
    const [, stated, rest] = /^(?:(\d{4})年)?(.*)$/.exec(title);
    const year = stated ?? String(published ?? '').slice(0, 4);
    const quarter = Object.keys(QUARTERS).find(words => rest.startsWith(words));
    if (quarter) return {period: QUARTERS[quarter] + ' of ' + year, rest: rest.slice(quarter.length), quarterly: true};
    const [months, first, last] = /^(?:(\d{1,2})[—－–-])?(\d{1,2})月份?/.exec(rest) ?? [];
    if (!months) return {period: year, rest, quarterly: !!stated};
    const name = month => MONTHS[Number(month) - 1];
    return {period: (first ? name(first) + '–' : '') + name(last) + ' ' + year, rest: rest.slice(months.length), quarterly: false};
  }

  // A change counts only where the bureau states it against a year earlier (同比, 比上年). One on the month before (环比)
  // is another figure. Most titles leave the basis out ("利润增长14.8%"): their figure counts once the release's own text
  // gives it with one. Industrial output is stated in real terms there ("同比实际增长4.6%").
  const BASES = ['同比', '同比实际', '比上年', '比上年同期'];
  const STATED = /^同比(增长|上涨|下降)(\d+(?:\.\d+)?)%$/, BARE = /^(增长|上涨|下降)(\d+(?:\.\d+)?)%$/;
  const AFTER_SUBJECT = /^(?:(?!其中)[^。；]){0,60}?(?:同比|比上年(?:同期)?)(增长|上涨|下降)(\d+(?:\.\d+)?)%/;
  function signed(match) {
    if (!match) return null;
    const [, direction, value] = match;
    return direction === '下降' ? -Number(value) : Number(value);
  }
  function textChange(text, words, subject) {
    const bare = BARE.exec(words);
    if (bare) return BASES.some(basis => text.includes(basis + words)) ? signed(bare) : null;
    const start = text.indexOf(subject);
    return start < 0 ? null : signed(AFTER_SUBJECT.exec(text.slice(start + subject.length)));
  }
  function changeSentence({name, plural}, change, period) {
    const direction = change > 0 ? ' rose ' : ' fell ';
    const flat = plural ? ' were unchanged' : ' was unchanged';
    return name + (change === 0 ? flat : direction + Math.abs(change).toFixed(1) + '%') + ' from a year earlier in ' + period + '.';
  }

  // The sentence as far as the brief's own figures and the title allow, or null.
  function chinaText(series, words, period, brief) {
    const [value, month] = series.monthly?.(brief) ?? [];
    if (known(value) && month === period.slice(0, 3) + period.slice(-5)) {
      return series.sentence ? series.sentence(value, period, brief) : changeSentence(series, Number.parseFloat(value), period);
    }
    if (series.share) {
      const [, share] = /^为(\d+(?:\.\d+)?)%$/.exec(words) ?? [];
      return share ? 'Industrial firms used ' + share + '% of their capacity in ' + period + '.' : null;
    }
    const change = signed(STATED.exec(words));
    return change === null ? null : changeSentence(series, change, period);
  }

  // The release's page gives its time to the minute in its head, and what its title leaves open in its text.
  function chinaPage(html, event) {
    const [, year, month, day, clock] = /name="PubDate"\s+content="(\d{4})\/(\d{2})\/(\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)"/.exec(html) ?? [];
    if ([year, month, day].join('-') === event.day) Object.assign(event, timed(Date.parse(event.day + 'T' + clock + ':00+08:00'), SHANGHAI));
    if (event.text !== null || !(event.series.page || BARE.test(event.words))) return;
    const change = textChange(plain(html).replaceAll(' ', ''), event.words, event.series.page);
    if (change === null) throw new Error('no change on a year earlier was found in the release');
    event.text = changeSentence(event.series, change, event.period);
  }

  function chinaEvents(listing, brief) {
    const events = [];
    for (const {url, title, date} of listing) {
      const {period, rest, quarterly} = chinaPeriod(title, date);
      const series = CN_SERIES.find(row => row.title.test(rest) && (!row.quarterly || quarterly));
      if (!series) continue;
      const words = rest.replace(series.title, '');
      events.push(release(series, period, date ? dated(date) : UNDATED, {url, words, text: chinaText(series, words, period, brief)}));
    }
    return datable(events);
  }
  // The China fetch has read the bureau's list already.
  function readChina({listing, brief, fail}) {
    try { return {events: chinaEvents(listing, brief), unread: [], checked: [BUREAU]}; } catch (e) {
      fail(BUREAU, e);
      return {events: [], unread: [BUREAU], checked: []};
    }
  }

  // page: reads a release's own page. gap: the time since the brief before.
  const EDITIONS = {
    US: {file: 'latest-us.json', order: US_SERIES, read: readUs, gap: () => DAY},
    // Monday's brief follows Friday's.
    CN: {file: 'latest-cn.json', order: CN_SERIES, read: readChina, page: chinaPage, gap: now => (new Date(now).getUTCDay() === 1 ? 3 * DAY : DAY)},
  };

  // ---- The record of earlier briefs ----
  // since: when the list began. shown: each release, and the time of the brief that first listed it, or null for one
  // that came out before the list began: no brief has listed it, and none will. months: the last month settled for
  // each labour figure. `state` says how far the record can be trusted. known: it is the last brief's. stale: a brief
  // in between left no file, and its post may have listed a release. lost: there is none.
  // The first list starts from the brief before it, which had none. An entry of the wrong form is left behind, so a
  // damaged record cannot trouble every later run.
  async function readRecord({file, order}, {text, fail, now, gap}) {
    let last = null;
    for (const place of PUBLISHED) {
      try { last = JSON.parse(await text(place + file)); break; } catch (e) { fail('Last published brief', e); }
    }
    const written = Date.parse(last?.generatedAt), usable = written <= now, time = usable ? written : now - gap;
    const kept = last?.officialReleases?.memory, since = Date.parse(kept?.since);
    const entries = (list, valid) => Object.fromEntries(list.filter(([, value]) => valid(value)));
    const aMonth = value => MONTH.test(value);
    if (usable && since <= time) {
      return {last: time, state: now - time > gap + DAY / 2 ? 'stale' : 'known', since,
        shown: entries(Object.entries(kept.shown ?? {}), listed => listed === null || Date.parse(listed) <= now), months: entries(Object.entries(kept.months ?? {}), aMonth)};
    }
    const first = usable && !last.officialReleases, rows = first && Array.isArray(last.economic) ? last.economic : [];
    const months = order.filter(row => row.fact).map(({name, fact}) => [name, rows.find(row => row?.factKey === fact)?.period]);
    return {last: time, state: first ? 'known' : 'lost', since: time, shown: {}, months: entries(months, aMonth)};
  }

  // ---- What is new ----
  function isNew({key, from, until}, {since, shown, now}) {
    if (from > now || until < Math.max(since, now - REMEMBER) || shown[key] === null) return false;
    const listed = Date.parse(shown[key]);
    return Number.isNaN(listed) || now - listed < RERUN;
  }

  // What a reader would otherwise misread: a release after the close this brief reports cannot have moved those prices,
  // and an older one should have been in an earlier brief.
  function remarks({key, from, until}, {last, state, shown, now, gap, close}) {
    const out = [];
    if (from >= close) out.push('after the close shown');
    else if (until >= close) out.push('may have come after the close shown');
    if (!known(shown[key]) && state === 'known' && until <= last) out.push('missed by the last brief');
    if (!known(shown[key]) && state === 'stale' && from < now - gap) out.push('may repeat an earlier post');
    return out.length ? ' (' + out.join('; ') + ')' : '';
  }

  // What the brief publishes of a release. A link that is no web address, or a text far longer than any publisher's
  // summary, is left out; the release is named all the same.
  const LINK = /^https?:\/\/[a-z0-9.-]+(?:[/?#][^\s<>"'\\]*)?$/i, LONGEST = 1000;
  function itemOf(event, clock) {
    const {series, period, day, from, until, text, url} = event, publisher = series.publisher ?? BUREAU;
    return {name: series.name, period, publisher,
      from: publisher + (event.month ? ', updated on FRED ' : ', ') + shortDay(day) + remarks(event, clock),
      published: from === until ? iso(from) : day,
      text: text && text.length <= LONGEST ? text : [series.name, period].filter(Boolean).join(', ') + ': released; see the publisher\'s page for the figures.',
      url: LINK.test(url) ? url : null};
  }

  // The outcome, and the lines under the list, the same in the post and on the page. quiet: every publisher was read,
  // and none had a release. partial: none was found, and something could not be read. failed: nobody could be read.
  function statusOf(items, checked, notes) {
    if (items.length) return 'delivered';
    if (!checked.length) return 'failed';
    return notes.length ? 'partial' : 'quiet';
  }
  function outcome({items, undated, unread, checked, state}) {
    const notes = [], names = undated.map(({series}) => series.name);
    if (unread.length && checked.length) notes.push('Not read: ' + unread.join(', ') + '.');
    if (names.length) notes.push('Left out, without a readable date: ' + [...new Set(names)].join('; ') + '.');
    if (state === 'lost') notes.push('The record of earlier briefs could not be read, so a release may be missing or repeated.');
    const status = statusOf(items, checked, notes), who = '. Checked: ' + checked.join(', ') + '.';
    const moving = ['BLS', 'Census Bureau'].filter(name => items.some(({publisher}) => publisher === name));
    if (moving.length) notes.push(moving.join(' and ') + ' links open the newest release.');
    const opening = {quiet: 'None' + who, partial: 'None found' + who, failed: 'None listed: no publisher could be read.'}[status];
    return {status, checked, notes: opening ? [opening, ...notes] : notes, items};
  }

  // The bureau's server is slow at times and quick a moment later: of 76 pages read on 30 December 2026, nine took more
  // than the 20 seconds a request may last. So a page that fails is asked once more while there is time.
  async function askTwice(ask, hasTime) {
    try { return await ask(); } catch (e) {
      if (!hasTime()) throw e;
      return ask();
    }
  }
  async function assemble({events, unread, checked}, {order, page, record, text, fail, hasTime, now, gap, close}) {
    const clock = {...record, now, gap, close};
    // A publisher's list runs from the newest down, so of two entries for one release the first stands.
    const found = events.filter((event, i) => events.findIndex(({key}) => key === event.key) === i && isNew(event, clock));
    for (const event of found) {
      const readPage = event.series.statement ?? page;
      if (!readPage || event.undated || !hasTime()) continue;
      try { readPage(await askTwice(() => text(event.url), hasTime), event); } catch (e) { fail(event.series.name + ' release', e); }
    }
    // Asked again: with its exact time read, a release can prove older than the list.
    const fresh = found.filter(event => isNew(event, clock)).sort((a, b) => order.indexOf(a.series) - order.indexOf(b.series));
    const listed = fresh.filter(event => !event.undated), undated = fresh.filter(event => event.undated);
    const items = listed.map(event => itemOf(event, clock));

    const shown = Object.fromEntries(Object.entries(record.shown).filter(([, time]) => now - (time === null ? record.since : Date.parse(time)) < REMEMBER));
    for (const {key} of listed) shown[key] ??= iso(now);
    // One that its page dates before the list began is not this list's, and that page is not read again.
    for (const {key, until} of found) if (until < record.since) shown[key] = null;
    const settled = events.filter(({month, until}) => month && until <= now).map(({series, month}) => [series.name, month]);
    return {...outcome({items, undated, unread, checked, state: record.state}),
      memory: {since: iso(record.since), shown, months: {...record.months, ...Object.fromEntries(settled)}}};
  }

  // `request` reads an address, `updated` the time FRED last updated a series, `fail` records a source that could not
  // be read, `hasTime` guards the run's budget. `listing` holds the bureau's newest releases, `close` the time of the
  // close this brief reports. If anything breaks, the record of earlier briefs is still carried on.
  async function gather(edition, {request, updated, fail, hasTime, now, close, brief, listing = []}) {
    const {file, order, read, page, gap: gapAt} = EDITIONS[edition], gap = gapAt(now);
    const text = url => request({method: 'GET', url, timeout: 20000, json: false});
    const record = await readRecord({file, order}, {text, fail, now, gap});
    try {
      return await assemble(await read({text, updated, fail, now, brief, listing, record}), {order, page, record, text, fail, hasTime, now, gap, close});
    } catch (e) {
      fail('Official releases', e);
      return {status: 'failed', checked: [], notes: ['None listed: this step did not finish.'], items: [],
        memory: {since: iso(record.since), shown: record.shown, months: record.months}};
    }
  }

  return {gather};
})();
