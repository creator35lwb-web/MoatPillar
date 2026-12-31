// What official publishers released since the last brief (W77): selected statistics and Federal Reserve decisions. The
// list is for readers. No AI model sees it, and no reading, grade or ledger entry uses it.
// The US publishers write in English, so the brief quotes their own sentence. China's statistics bureau writes in
// Chinese, so a fixed English sentence carries its figure.
// A release is listed once, in the first brief that finds it. Each published brief carries the record of what earlier
// ones listed, so a release that came late, or whose publisher could not be read that day, still follows under its own
// date. A remark about its time is made only when it is proven, and what could not be read or dated is named.
// It also says which of the brief's own figures have to wait: until their release is settled, or because the answer is
// older than what an earlier brief had.
const MP_RELEASES = (function () {
  const HOUR = 3600000, DAY = 24 * HOUR;
  // How long a listed release stays on record, and the oldest period that can still be news. Among 156 releases read on
  // 30 December 2026 the longest wait after a period was 84 days, for a third estimate of GDP.
  const REMEMBER = 150 * DAY;
  const RERUN = 6 * HOUR;      // a second run this soon after the first lists the same releases again
  const EARLY = 11 * DAY;      // a period is over by its release; the PMI comes out on its last day, or before a holiday
  const NEW_YORK = 'America/New_York', SHANGHAI = 'Asia/Shanghai';
  const BUREAU = 'National Bureau of Statistics';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTH = /^[A-Z][a-z]{2} \d{4}$/;   // a month on record, "Nov 2026"
  const monthOf = at => MONTHS[Number(at.slice(5)) - 1].slice(0, 3) + ' ' + at.slice(0, 4);   // from "2026-11"
  const twoFigures = number => String(number).padStart(2, '0');
  const known = value => value !== undefined && value !== null && value !== '' && value !== 'N/A';
  const iso = time => new Date(time).toISOString();
  const lastDay = (year, month) => Date.UTC(year, month, 0);   // of a month counted from 1
  // The last day of a period of the brief's figures: 2026-12-29, 2026-11, 2026-Q3 or 2025. NaN: it is none.
  function endOf(at) {
    const [, year, quarter, month = 12, day] = /^(\d{4})(?:-Q([1-4])|-(0[1-9]|1[0-2])(?:-(\d\d))?)?$/.exec(at) ?? [];
    if (day) return Date.parse(at);
    return lastDay(Number(year), quarter ? quarter * 3 : Number(month));
  }
  // No figure goes back (W90). An answer that is older than what an earlier brief had is an old page, and no news.
  const wentBack = (key, figures, {newest}) => figures[key]?.at < newest[key];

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
  // day, open when nothing can be read. `day` is the publisher's own. Midnight in New York is at 04:00 or 05:00 UTC, so
  // a day there is bounded by the earlier one before it and the later one after it.
  const timed = (time, zone) => ({day: new Date(time).toLocaleDateString('sv-SE', {timeZone: zone}), from: time, until: time});
  const MIDNIGHT = {[NEW_YORK]: ['-04:00', '-05:00'], [SHANGHAI]: ['+08:00', '+08:00']};
  function dated(day, zone) {
    const [from, until] = MIDNIGHT[zone].map(offset => Date.parse(day + 'T00:00:00' + offset));
    return {day, from, until: until + DAY};
  }
  // The moment at which a clock in New York shows this time on this day.
  const inNewYork = (day, clock) => MIDNIGHT[NEW_YORK].map(offset => Date.parse(day + 'T' + clock + ':00' + offset))
    .find(time => new Date(time).toLocaleString('sv-SE', {timeZone: NEW_YORK}) === day + ' ' + clock + ':00');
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

  // ---- What identifies a release, and proves it ----
  // Only a page on the publisher's own website is evidence (W83).
  const SITES = {'Federal Reserve': 'federalreserve.gov', BEA: 'bea.gov', 'Census Bureau': 'census.gov', BLS: 'bls.gov', [BUREAU]: 'stats.gov.cn'};
  function officialLink(link, publisher) {
    const [, host, path] = /^(?:https?:\/\/)?([a-z0-9.-]+)(\/[^\s<>"'\\]*)?$/i.exec(link) ?? [];
    return host && ('.' + host.toLowerCase()).endsWith('.' + SITES[publisher]) ? 'https://' + host + (path ?? '/') : null;
  }

  // The Federal Reserve and the bureau name a page after the day it was made: "monetary20261209a", "t20261215_1966082".
  function pageOf(link) {
    const [id, ...day] = /(?:monetary|t)(\d{4})(\d\d)(\d\d)\w*(?=\.html?$)/.exec(link) ?? [];
    return {id, day: id && day.join('-')};
  }

  // One release: its series, the period it is about and the day that ended it, when it came out, and its page. What
  // identifies it is that period, with the stage of a GDP estimate. A Federal Reserve event has none and goes by its own
  // page, and so does a release of the bureau whose period cannot be told. The date is no part of it: the same release
  // under a new date is not a new one (W83). `placed`: it can be listed, for it has its date and something identifies it.
  // A period that is not over when its release comes out was misread or misprinted: it is left out, with the text.
  function release(series, {period = null, ended}, when, {url, text, ...rest}) {
    const link = officialLink(url, series.publisher ?? BUREAU), page = pageOf(link);
    const early = ended - when.until > EARLY, about = early ? null : period;
    const id = about ?? page.id ?? (series.publisher === 'Federal Reserve' ? when.day : null);
    return {series, ...when, period: about, ended: ended ?? Date.parse(page.day), url: link, text: early ? null : text,
      key: series.name + '|' + id, placed: !when.undated && !!id, ...rest};
  }

  // ---- The US publishers ----
  const FEEDS = {
    'Federal Reserve': 'https://www.federalreserve.gov/feeds/press_monetary.xml',
    'Census Bureau': 'https://www.census.gov/economic-indicators/indicator.xml',
  };
  // The Bureau of Economic Analysis has a feed too, but on a server that closes it to programs. These pages are open, and
  // each shows the newest release of its kind.
  const BEA_PAGES = {GDP: 'https://www.bea.gov/data/gdp/gross-domestic-product', income: 'https://www.bea.gov/data/income-saving/personal-income'};
  // Which releases count, by the publisher's own title. The list keeps this order. says: how the publisher begins its
  // words on it. part: what a statistic is called where the brief could settle one of a publisher's and not the other.
  // figure: the brief's own, which waits for its release. plan: its entries in our calendar. fact: its row in the briefs
  // before this list began.
  const US_SERIES = [
    {name: 'Fed policy decision', publisher: 'Federal Reserve', title: /^Federal Reserve issues FOMC statement/, statement: decision},
    {name: 'Consumer prices (CPI)', part: 'consumer prices', publisher: 'BLS', figure: 'cpi', plan: 'us-cpi-', fact: 'cpiValue', url: 'https://www.bls.gov/news.release/cpi.nr0.htm'},
    {name: 'Unemployment', part: 'unemployment', publisher: 'BLS', figure: 'unemployment', plan: 'us-empsit-', fact: 'unemploymentValue', url: 'https://www.bls.gov/news.release/empsit.nr0.htm'},
    {name: 'GDP', part: 'GDP', publisher: 'BEA', figure: 'gdp', page: BEA_PAGES.GDP, plan: 'us-gdp-', title: /^(?:GDP|Gross Domestic Product)\b.* Estimate\)/,
      says: /^Real (?:gross domestic product|GDP)(?: \(GDP\))? (in|de)creased at an annual rate of (less than )?([\d.]+) percent in the (\w+) quarter(?: of (\d{4}))?$/},
    {name: 'Personal income and spending', part: 'personal income', publisher: 'BEA', page: BEA_PAGES.income, title: /^Personal Income and Outlays/,
      says: /^Personal income (in|de)creased (?:(?:less than )?\$[\d.,]+ \w+ \()?(less than )?([\d.]+) percent(?: at a monthly rate\))? in (\w+)(?: (\d{4}))?$/,
      also: /personal consumption expenditures \(PCE\) (?:in|de)creased (?:less than )?\$[\d.,]+ [a-z]+ \([^)]*\)/},
    {name: 'Retail sales', publisher: 'Census Bureau', title: /^Advance Monthly Sales for Retail/, says: /^(?:Advance estimates of )?U\.S\. retail and food services sales for /},
    {name: 'Trade in goods and services', publisher: 'Census Bureau', title: /^U\.S\. International Trade in Goods and Services/, says: /^The nation['’]s international trade (?:deficit|surplus) in goods and services /},
    {name: 'Durable goods orders', publisher: 'Census Bureau', title: /^Advance Monthly Manufacturers/, says: /^New orders for manufactured durable goods in /},
    {name: 'Housing starts', publisher: 'Census Bureau', title: /^New Residential Construction/, says: /^Privately-owned housing starts in /},
    {name: 'New home sales', publisher: 'Census Bureau', title: /^New Home Sales/, says: /^Sales of new single-family houses in /},
    {name: 'Trade in goods, advance figure', publisher: 'Census Bureau', title: /^Advance U\.S\. International Trade in Goods/, says: /^The advance international trade (?:deficit|surplus) in goods /},
    {name: 'Fed meeting minutes', publisher: 'Federal Reserve', title: /^Minutes of the Federal Open Market Committee/},
  ];

  function feedItems(xml) {
    const tag = (block, name) => (block.split('<' + name + '>')[1] ?? '').split('</' + name + '>')[0].replace('<![CDATA[', '').replace(']]>', '').trim();
    return String(xml ?? '').split(/<item[\s>]/).slice(1).map(block => ({title: plain(tag(block, 'title')), link: tag(block, 'link'),
      description: tag(block, 'description'), published: tag(block, 'pubDate')}));
  }

  // "3rd Quarter 2026, third estimate" from a title of the BEA; the Census Bureau's table starts with its month.
  const US_PERIOD = new RegExp(String.raw`(?:([1-4])\w\w Quarter(?: and Year)?|(${MONTHS.join('|')})) (\d{4})`);
  function feedPeriod(publisher, {title, description}) {
    if (publisher === 'Federal Reserve') return {};
    const [span, quarter, month, year] = US_PERIOD.exec(publisher === 'BEA' ? title : /<br>([^:<]+):/.exec(description)?.[1]) ?? [];
    if (!span) return {};
    const [, estimate] = /\((\w+ Estimate)\)/.exec(title) ?? [];
    return {period: [span, estimate?.toLowerCase()].filter(Boolean).join(', '), ended: lastDay(Number(year), quarter ? quarter * 3 : MONTHS.indexOf(month) + 1)};
  }

  // The words of a feed's entry, or null. A right title proves nothing about the words below it, so they count only where
  // they begin as the publisher begins them on this statistic, for the whole country, and name its month and year before
  // any other (W90). The Census Bureau's summary ends where its table begins.
  const A_MONTH = new RegExp(String.raw`\b(${MONTHS.join('|')})\b(?: (\d{4}))?`);
  function feedWords({title, description}, {publisher, says}, {period}) {
    if (publisher === 'Federal Reserve') return title + '.';
    const words = plain(description.replace(/^<p>/, '').split(/<p>|<\/p>/)[0]).replaceAll(/[*°]/g, '');
    const [month, year] = period?.split(' ') ?? [], [, named, of = year] = A_MONTH.exec(words) ?? [];
    return named && named === month && of === year && says.test(words) ? words : null;
  }

  // The statement's own words, from the page of that day (W90). Until they are read, the release goes by its title.
  function decision(html, event) {
    const page = plain(html), [, day] = /([A-Z][a-z]{2,8} \d{1,2}, \d{4}) Federal Reserve issues FOMC statement/.exec(page) ?? [];
    if (dayIn(day) !== event.day) throw new Error('its page is not the statement of that day');
    const [, words] = /decided to ((?:maintain|raise|lower) the target range for the federal funds rate [^.]{5,120} percent)/.exec(page) ?? [];
    if (!words) throw new Error('the decision was not found in the statement');
    event.text = 'The Federal Open Market Committee decided to ' + words + '.';
    event.moves = !words.startsWith('maintain');
  }

  function feedEvents(publisher, xml) {
    const events = [];
    for (const item of feedItems(xml)) {
      const series = US_SERIES.find(row => row.publisher === publisher && row.title?.test(item.title));
      if (!series) continue;
      const about = feedPeriod(publisher, item);
      events.push(release(series, about, feedTime(item.published), {text: feedWords(item, series, about), url: item.link}));
    }
    return datable(events);
  }

  // ---- The Bureau of Economic Analysis ----
  // Its feed lies on a server that closes it to programs, and keeps only a part of its releases. Its page for each
  // statistic is open: it shows the newest release with its day, and the day of the next one. The two pages are read,
  // judged and named one by one, because one of them proves nothing about the other (W89).
  function dayIn(words) {
    const [, month, day, year] = /([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(words) ?? [];
    return MONTHS.includes(month) ? [year, twoFigures(MONTHS.indexOf(month) + 1), twoFigures(day)].join('-') : null;
  }
  // What a page shows: title, period, link and first paragraph of the release, its day, and the day of the next. `tile` is
  // the figure beside it, such as "Q3 2026 (3rd)" and "+4.3%".
  function beaPage(html) {
    const card = String(html).split('card-news-release">')[1] ?? '', part = (from, to) => (card.split(from)[1] ?? '').split(to)[0];
    const dayOf = label => dayIn(new RegExp('<strong>' + label + String.raw` [Rr]elease:</strong>(?:&nbsp;|\s)*([A-Z][a-z]+ \d{1,2}, \d{4})`).exec(card)?.[1]);
    const day = dayOf('Current'), [, path = ''] = /href="(\/news\/[^"\s]+)"/.exec(card) ?? [], title = plain(part('<h2 class="panel-title">', '</h2>'));
    if (!day) throw new Error('the page does not show its newest release');
    return {title, period: feedPeriod('BEA', {title}).period, link: path && 'https://www.bea.gov' + path, text: part('<p>', '</p>'), day, next: dayOf('Next'),
      tile: [...part('<tr class="item-fact-row">', '</tr>').matchAll(/field--item">([^<]+)</g)].map(([, words]) => plain(words))};
  }
  // The words under a title, or null: the release is then listed without them. The BEA opens its releases on states and
  // counties much alike, so only the sentence counts that it writes on this statistic for the whole country, about the
  // period and the estimate of the title, and with the rate on the page beside it where one can be read (W90). It is kept
  // without a quarter's list of months and its closing "according to … released today by the U.S. Bureau …". A second
  // figure is taken from the sentence after it, unless that one names a period of its own.
  const QUARTERS = ['first', 'second', 'third', 'fourth'], A_PERIOD = new RegExp(String.raw`\b(?:${MONTHS.join('|')}|quarter|\d{4})\b`);
  function beaWords({says, also}, {title, text, tile}) {
    const [first, second = ''] = plain(text).replaceAll(/(?<=\() | (?=\))/g, '').split(/(?<!U\.S)\. /);
    const [opening, closing] = first.replace(/\.$/, '').replace(/ \(\w+, \w+, and \w+\)/, '').split(/,? according to /);
    const [, way, less, rate, span, year] = says.exec(opening) ?? [], [, quarter, month, of] = US_PERIOD.exec(title) ?? [];
    const estimate = /\((\w+) Estimate\)/.exec(title)?.[1].toLowerCase(), stage = /^the (\w+) estimate\b/.exec(closing)?.[1];
    if (!span || span !== (QUARTERS[quarter - 1] ?? month) || (year ?? of) !== of || (stage ?? estimate) !== estimate) return null;
    const beside = Number.parseFloat(tile[1]), sign = way === 'de' ? -1 : 1, said = less ? 0 : sign * Number(rate);
    if (!Number.isNaN(beside) && beside !== said) return null;
    const more = A_PERIOD.test(second) ? null : also?.exec(second)?.[0];
    return opening + (stage ? ' (' + stage + ' estimate)' : '') + (more ? '; ' + more : '') + '.';
  }
  // A release's own page repeats its title and names its hour: "EMBARGOED UNTIL RELEASE AT 8:30 a.m. EST, Wednesday,
  // December 23, 2026". Null: it is the page of another release, or of another day. Two pages may set a comma differently.
  const wordsOnly = text => text.replaceAll(/\W+/g, ' ');
  function hourOf(html, {title, day}) {
    const words = plain(html), [, hour, minute, half, on] = /RELEASE AT (\d{1,2}):(\d\d) ([ap])\.m\. E[SD]T, \w+, (\w+ \d{1,2}, \d{4})/.exec(words) ?? [];
    if (!hour) throw new Error('its page names no hour');
    const clock = twoFigures((Number(hour) % 12) + (half === 'p' ? 12 : 0)) + ':' + minute;
    return wordsOnly(words).includes(wordsOnly(title)) && dayIn(on) === day ? inNewYork(day, clock) : null;
  }
  // The releases of this kind that our calendar plans. `at` is what an entry's name adds: a day, or the month it is about.
  const plansOf = ({plan, publisher}, calendar) => (plan && Array.isArray(calendar?.events) ? calendar.events : []).filter(event => String(event?.id).startsWith(plan))
    .map(({id, utc}) => ({at: id.slice(plan.length), time: Date.parse(utc)})).filter(({at, time}) => endOf(at) > 0 && time > 0).map(one => ({...one, day: timed(one.time, publisher ? NEW_YORK : SHANGHAI).day}));
  const firstDay = plans => plans.map(({day}) => day).sort((a, b) => a.localeCompare(b))[0];
  // The first day on which a newer release than the one shown was due, by the page's own word or by our calendar. The
  // page names no hour. Nearly every release comes out at 8:30. A plan never proves a release. It can prove a gap.
  function dueSince({day, next}, plans, now) {
    const own = next && !plans.some(plan => plan.day === next) ? [{day: next, time: inNewYork(next, '08:30')}] : [];
    return firstDay([...plans, ...own].filter(plan => plan.day > day && plan.time <= now));
  }
  // What keeps the release shown from being the newest there is: one that was due since, or no word on when the next is.
  function behind(card, plans, now) {
    const due = dueSince(card, plans, now);
    if (due) return {kind: 'due', due};
    return card.next > card.day || plans.some(({day}) => day > card.day) ? null : {kind: 'open'};
  }
  // From when on a release counts as out: from the hour on its own page, else from the one our calendar plans for that
  // day, else from the end of the day in New York. Null: its page is about another release, or another day. The brief
  // states an hour only if the publisher does: a plan says when a release was due, not when it came out (W90).
  async function outSince(event, card, plans, {text, hasTime, fail}) {
    try {
      if (event.url && hasTime()) {
        const hour = hourOf(await askTwice(() => text(event.url), hasTime), card);
        if (hour) Object.assign(event, timed(hour, NEW_YORK));
        return hour;
      }
    } catch (e) { fail('BEA ' + event.series.name + ' release', e); }
    return plans.find(({day}) => day === card.day)?.time ?? event.until;
  }
  // The estimates of a quarter in their order. After the shutdown of 2025 the BEA had an initial and an updated one.
  const ESTIMATES = ['advance', 'initial', 'second', 'updated', 'third'];
  const estimateOf = period => ESTIMATES.indexOf(/, (\w+) estimate$/.exec(period)?.[1]);
  // Whether an earlier brief had a later release of this kind: of a later period, or a later estimate of the same one. An
  // estimate of another name has no place in that order and is not judged.
  function superseded({series, period, ended}, {shown}) {
    const own = estimateOf(period), had = Object.keys(shown).map(key => key.split('|')).filter(([name]) => name === series.name)
      .map(([, about = '']) => ({ended: feedPeriod('BEA', {title: about}).ended, estimate: estimateOf(about)}));
    return had.some(one => one.ended > ended || (one.ended === ended && own >= 0 && one.estimate > own));
  }
  // One page's newest release, and what is left open. Until its hour has passed for certain a release is held, on no
  // record, and tried again in the next brief. A page that shows an earlier release than a brief has had is an old copy.
  async function beaRelease(series, run) {
    const {text, calendar, record, now} = run, card = beaPage(await text(series.page)), plans = plansOf(series, calendar), held = {events: [], issue: {kind: 'held'}};
    const event = release(series, feedPeriod('BEA', card), dated(card.day, NEW_YORK), {url: card.link, text: beaWords(series, card)});
    if (!series.title.test(card.title) || !event.period) throw new Error('the page does not show a release of this statistic');
    if (superseded(event, record)) return {events: [], issue: {kind: 'older'}};
    if (event.from > now) return held;
    if (isNew(event, {...record, now})) {
      const out = await outSince(event, card, plans, run);
      if (out === null || out > now) return held;
    }
    return {events: [event], issue: wentBack(series.figure, run.figures, record) ? {kind: 'older'} : behind(card, plans, now)};
  }

  // Each feed reaches back for weeks: an answer that names none of the releases, or dates none of them, is no list that
  // was read, and proves no quiet day.
  function datable(events) {
    if (events.every(event => event.undated)) throw new Error('the answer names none of the releases, or dates none');
    return events;
  }

  // ---- The Bureau of Labor Statistics ----
  // The labour department's website refuses automated readers. Its data service gives the brief its two main figures, so
  // a later month than the last one settled is a new release. The service does not say when a figure came out, and the
  // department's schedule, which our calendar keeps, says only when it was due. So the list names the planned day as one,
  // and claims no other (W90). The line repeats no figure: it stands under Economy.
  const monthEnd = month => lastDay(Number(month.slice(-4)), MONTHS.findIndex(name => name.startsWith(month.slice(0, 3))) + 1);
  // What the publisher has planned for one of its figures, from the last month settled on: by our calendar, and by the
  // record where the calendar cannot tell. It can be out of reach, and it drops a plan a week after its day. A plan that
  // it should still have, and has not, was taken back.
  function plansFor(series, {calendar, record, now}) {
    const listed = plansOf(series, calendar), silent = !Array.isArray(calendar?.events) || !calendar.events.length, settled = record.months[series.name];
    const kept = plansOf({...series, plan: series.name + '|'}, {events: Object.entries(record.plans).map(([id, utc]) => ({id, utc}))})
      .filter(({at, time}) => (silent || now - time > 7 * DAY) && !listed.some(plan => plan.at === at));
    return [...listed, ...kept].filter(({at}) => !settled || endOf(at) >= monthEnd(settled));
  }
  const onRecord = (series, plans) => plans.map(({at, time}) => [series.name + '|' + at, iso(time)]);
  // The release of a month, out by now. Until its plan is known each brief names it as one without a day, and tries
  // again: it is settled once it is listed (W90). Where no month is on record, a new release cannot be told from an old
  // one: then it is named once, or goes by its plan. where: whether the brief shows its figure.
  function laborEvent(series, {at, plan, where, settled, now}) {
    const month = monthOf(at), until = plan && !settled ? plan.time : now, when = plan ? {day: plan.day, from: plan.time, until, planned: true} : {...UNDATED, until};
    return release(series, {period: month, ended: endOf(at)}, when, {settles: plan || !settled ? month : null, url: series.url, text: series.name + ': the ' + month + ' figure is out' + where + '.'});
  }
  // A month that the service shows before its planned hour is held, and one that it does not show after it is named.
  // latest: a newer month than the figure's own. It is out, but the brief's figure cannot be calculated for it.
  async function laborRelease(series, run) {
    const {figures, record, fail, now} = run, figure = figures[series.figure], at = figure?.latest ?? figure?.at;
    if (!at) throw new Error('its figure is missing');
    const settled = record.months[series.name], since = settled ? endOf(at) - monthEnd(settled) : Infinity;
    if (endOf(at) + DAY > now) throw new Error('its newest month is not over');
    if (since < 0 || wentBack(series.figure, figures, record)) return {events: [], issue: {kind: 'older'}};
    const plans = plansFor(series, run), plan = plans.find(one => one.at === at), due = firstDay(plans.filter(one => one.at > at && one.time <= now));
    if (plan?.time > now) return {events: [], issue: {kind: 'held'}};
    const issue = due ? {kind: 'due', due} : null, event = laborEvent(series, {at, plan, where: !issue && at === figure.at ? ', shown under Economy' : '', settled, now});
    const listedToday = now - timeOf(record.shown[event.key]) < RERUN;
    if (since === 0 && !listedToday) return {events: [], issue};
    if (!plan) fail('BLS ' + series.name, new Error('its release cannot be dated'));
    return {events: [event], issue};
  }

  // Each feed, each page of the BEA and each figure of the labour department by itself: one that is missing today hides
  // nothing of the others. `coverage` says for each what is left open, or null. `plans` go on record.
  async function readUs(run) {
    const {text, published, fail} = run, events = [], coverage = [], calendar = await published('calendar.json', 'Release calendar');
    async function collect(publisher, read, {name, part, figure} = {}) {
      let issue = {kind: 'unread'};
      try {
        const found = await read();
        events.push(...found.events);
        issue = found.issue ?? null;
      } catch (e) { fail([publisher, name].filter(Boolean).join(' '), e); }
      coverage.push({publisher, part, figure, issue});
    }
    const feed = publisher => collect(publisher, async () => ({events: feedEvents(publisher, await text(FEEDS[publisher]))}));
    const each = async (publisher, read) => {
      for (const series of US_SERIES.filter(row => row.publisher === publisher)) await collect(publisher, () => read(series, {...run, calendar}), series);
    };
    await feed('Federal Reserve');
    await each('BEA', beaRelease);
    await feed('Census Bureau');
    await each('BLS', laborRelease);
    const plans = US_SERIES.filter(({publisher}) => publisher === 'BLS').flatMap(series => onRecord(series, plansFor(series, {...run, calendar})));
    return {events, coverage, plans: Object.fromEntries(plans)};
  }

  // ---- China's statistics bureau ----
  // Its titles name the period, the statistic and mostly the change ("2026年1—11月份全国规模以上工业企业利润增长14.8%").
  // Prices and the PMI are the brief's own figures, for the month the title names, and our calendar has their days. For the
  // series with a `subject`, the words the release's text uses for it, the change is read there.
  const CN_SERIES = [
    // The bureau's quarterly report on the economy; an index of the economy's new drivers has a similar title.
    {name: 'GDP', title: /^(?:国民)?经济(?!.*指数)/, quarterly: true, subject: '国内生产总值'},
    {name: 'Consumer prices (CPI)', plural: true, title: /^居民消费价格/, part: 'consumer prices', figure: 'cpi', plan: 'cn-cpi-ppi-'},
    {name: 'Factory-gate prices (PPI)', plural: true, title: /^工业生产者出厂价格/, part: 'producer prices', figure: 'ppi', plan: 'cn-cpi-ppi-'},
    {name: 'Manufacturing PMI', title: /^中国采购经理指数/, part: 'manufacturing PMI', figure: 'pmi', plan: 'cn-pmi-',
      sentence: ({value, nonMfg}, period) => 'The manufacturing PMI was ' + value.toFixed(1) + ' in ' + period
        + (nonMfg ? ', the non-manufacturing index ' + nonMfg.toFixed(1) : '') + '.'},
    {name: 'Industrial output', title: /^规模以上工业增加值/, subject: '规模以上工业增加值'},
    {name: 'Retail sales', plural: true, title: /^社会消费品零售总额/, subject: '社会消费品零售总额'},
    {name: 'Fixed-asset investment', title: /^全国固定资产投资/, subject: '全国固定资产投资（不含农户）'},
    {name: 'Profits at larger industrial firms', plural: true, title: /^全国规模以上工业企业利润/, subject: '全国规模以上工业企业实现利润总额'},
    {name: 'Property development investment', title: /^全国房地产市场基本情况/, subject: '全国房地产开发投资'},
    {name: 'Industrial capacity use', title: /^全国规模以上工业产能利用率/, share: true},
    {name: 'Home prices in 70 cities', title: /^\d+个大中城市商品住宅销售价格/},
  ];
  // The spans the bureau names in words: their last month, and their name here.
  const SPANS = {一季度: [3, 'the first quarter'], 二季度: [6, 'the second quarter'], 三季度: [9, 'the third quarter'], 四季度: [12, 'the fourth quarter'],
    上半年: [6, 'the first half'], 前三季度: [9, 'the first three quarters']};
  // What a title names before its statistic: such a span, a month or several, or nothing, which is a whole year. `words`
  // finds the same span in the release's text: "11月份" is not a part of "1—11月份". `single`: it is one month.
  function chinaSpan(rest) {
    const span = Object.keys(SPANS).find(name => rest.startsWith(name));
    if (span) return {length: span.length, month: SPANS[span][0], name: SPANS[span][1] + ' of ', words: '(?<!前)' + span, quarterly: true};
    const [months, first, last] = /^(?:(1[0-2]|[1-9])[—－–-])?(1[0-2]|[1-9])月份?/.exec(rest) ?? [];
    if (!months) return {length: 0, month: 12, name: '', words: null, quarterly: true};
    const name = month => MONTHS[Number(month) - 1];
    return {length: months.length, month: Number(last), name: (first ? name(first) + '–' : '') + name(last) + ' ',
      single: !first, words: String.raw`(?<![\d—－–-])` + (first ? first + '[—－–-]' : '') + last + '月份?', quarterly: false};
  }
  // A title such as "前三季度经济…" gives no year. It is the one whose span ended shortly before the release was made: the
  // "12月份" of 15 January is December of the year before (W83). The bureau's longest wait in the past year was 28 days.
  function yearOf(month, made) {
    const day = Date.parse(made), year = new Date(day).getUTCFullYear();
    return [year, year - 1].find(one => day >= lastDay(one, month) - EARLY && day <= lastDay(one, month) + 100 * DAY);
  }
  // "2026年1—11月份…" is January–November 2026, and `rest` is what follows. Without a year and a span there is no period.
  function chinaPeriod(title, made) {
    const [, stated, rest] = /^(?:(\d{4})年)?(.*)$/.exec(title), span = chinaSpan(rest);
    const year = Number(stated) || (span.words && yearOf(span.month, made)) || null;
    return {rest: rest.slice(span.length), span, year, quarterly: span.quarterly && !!(stated || span.words),
      ...(year ? {period: span.name + year, ended: lastDay(year, span.month)} : {})};
  }

  // A change counts only where the bureau states it against a year earlier (同比, 比上年), for this subject and this period.
  // One on the month before (环比) is another figure. Most titles leave the basis out ("利润增长14.8%"), so the release's
  // own text decides. There the period, the subject, its amount and the change stand in one run of words (W83):
  // "1—11月份，全国规模以上工业企业实现利润总额74548.5亿元，同比增长14.8%". Another subject ("其中，餐饮收入同比…") or
  // another period breaks the run. The change on the month before may stand inside it.
  const MOVE = String.raw`(增长|上涨|下降)(\d+(?:\.\d+)?)%`, TITLE_MOVE = new RegExp('^(同比)?' + MOVE + '$');
  function signed(direction, value) {
    if (!direction) return null;
    return direction === '下降' ? -Number(value) : Number(value);
  }
  function statements(text, {span, series}) {
    const period = span.words ? String.raw`(?:(\d{4})年)?` + span.words + '，?' : String.raw`(?:(\d{4})年，?|全年)`;
    const amount = String.raw`(?:[\d.]+(?:万亿|亿)元)?，?(?:按不变价格计算，)?`, monthly = '(?:(?:环比|比上月)' + MOVE + '，)?';
    const run = new RegExp(period + series.subject + amount + monthly + '(?:同比(?:实际)?|比上年(?:同期)?)' + MOVE, 'g');
    return [...text.matchAll(run)].map(([, year, ...moves]) => ({year: Number(year) || null, monthly: signed(moves[0], moves[1]), yearly: signed(moves[2], moves[3])}));
  }
  // What the text settles. A title without a basis can mean either change, and the text says which. Where the two do not
  // agree, or the text names another year, the figure is left out.
  function settle(event, text) {
    const found = statements(text, event), [{yearly, monthly} = {}] = found;
    if (!found.length && event.text !== null) return;   // the title itself names the basis
    event.text = null;
    if (!found.length) throw new Error('no change on a year earlier was found in the release');
    if (found.some(({year}) => year && year !== event.year)) {
      event.period = null;
      throw new Error('its text names another year');
    }
    const [, basis, ...move] = TITLE_MOVE.exec(event.words) ?? [], own = signed(...move), meant = basis ? [yearly] : [null, yearly, monthly];
    if (found.some(one => one.yearly !== yearly) || !meant.includes(own)) throw new Error('its title and its text do not agree');
    event.text = changeSentence(event.series, yearly, event.period);
  }
  function changeSentence({name, plural}, change, period) {
    const direction = change > 0 ? ' rose ' : ' fell ';
    const flat = plural ? ' were unchanged' : ' was unchanged';
    return name + (change === 0 ? flat : direction + Math.abs(change).toFixed(1) + '%') + ' from a year earlier in ' + period + '.';
  }

  // The sentence as far as the brief's own figures and the title allow, or null.
  function chinaText(series, words, {period, span, year}, figures) {
    if (!period) return null;
    const own = figures[series.figure];
    if (own && span.single && own.at === year + '-' + twoFigures(span.month)) {
      return series.sentence ? series.sentence(own, period) : changeSentence(series, own.value, period);
    }
    if (series.share) {
      const [, share] = /^为(\d+(?:\.\d+)?)%$/.exec(words) ?? [];
      return share ? 'Industrial firms used ' + share + '% of their capacity in ' + period + '.' : null;
    }
    const [, basis, ...move] = TITLE_MOVE.exec(words) ?? [];
    return basis ? changeSentence(series, signed(...move), period) : null;
  }

  // The release's page gives its time to the minute in its head, and its change in its text.
  function chinaPage(html, event) {
    const [, year, month, day, clock] = /name="PubDate"\s+content="(\d{4})\/(\d{2})\/(\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)"/.exec(html) ?? [];
    if ([year, month, day].join('-') === event.day) Object.assign(event, timed(Date.parse(event.day + 'T' + clock + ':00+08:00'), SHANGHAI));
    if (event.series.subject && event.period) settle(event, plain(html).replaceAll(' ', ''));
  }

  function chinaEvents(listing, figures) {
    const events = [];
    for (const {url, title, date} of listing) {
      const about = chinaPeriod(title, pageOf(officialLink(url, BUREAU)).day ?? date), {rest, quarterly, span, year} = about;
      const series = CN_SERIES.find(row => row.title.test(rest) && (!row.quarterly || quarterly));
      if (!series) continue;
      const words = rest.replace(series.title, '');
      events.push(release(series, about, date ? dated(date, SHANGHAI) : UNDATED, {url, words, span, year, text: chinaText(series, words, about, figures)}));
    }
    return datable(events);
  }
  // The months of one of the brief's figures that the bureau has planned and that are not out: neither its list nor the
  // record has them, or a later one.
  function ahead(series, events, run) {
    const {record: {shown}, now} = run, found = events.filter(event => event.series === series && event.from <= now);
    const had = Object.keys(shown).map(key => key.split('|')).filter(([name]) => name === series.name).map(([, period = '']) => monthEnd(period));
    const isOut = ({at, day}) => had.some(ended => ended >= endOf(at)) || found.some(event => (event.period ? event.ended >= endOf(at) : event.day >= day));
    return plansFor(series, run).filter(plan => !isOut(plan));
  }
  // The China fetch has read the bureau's list already. One that is older than what an earlier brief had proves no quiet
  // day. Neither does one without a release that was due by now: it is late, or the list has fallen behind (W90). Our
  // calendar has the days of the brief's figures. The bureau kept them for all 29 releases of 2026 that were checked.
  async function readChina(run) {
    const {listing, figures, record, published, fail, now} = run, calendar = await published('calendar.json', 'Release calendar');
    let events = [], issue = CN_SERIES.some(({figure}) => wentBack(figure, figures, record)) ? {kind: 'older'} : null;
    try { events = chinaEvents(listing, figures); } catch (e) {
      fail(BUREAU, e);
      issue = {kind: 'unread'};
    }
    const own = CN_SERIES.filter(({plan}) => plan).map(series => ({series, plans: ahead(series, events, {...run, calendar})}));
    const each = own.map(({series: {part, figure}, plans}) => {
      const due = firstDay(plans.filter(({time}) => time <= now));
      return {publisher: BUREAU, part, figure, issue: due ? {kind: 'due', due} : null};
    });
    return {events, coverage: issue ? [{publisher: BUREAU, issue}] : [...each, {publisher: BUREAU, part: 'other statistics', issue: null}],
      plans: Object.fromEntries(own.flatMap(({series, plans}) => onRecord(series, plans)))};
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
  // each labour figure. The first list starts from the brief before it, which had none.
  // days: what each brief of the last days could not settle or place, for the Weekly. plans: when the labour department,
  // or China's bureau, had planned its releases. newest: the newest period that a brief has shown of each figure, and for
  // the target range the day of a decision to move it. The brief that is written from this run adds its own.
  // doubt: what came out before this time may have been listed without the record saying so, because a brief in between
  // left no file, or because a part of the record is damaged. Only without a doubt is a release called missed (W83).
  const WEEKLY = 10 * DAY;
  const isMap = value => typeof value === 'object' && value !== null && !Array.isArray(value);
  const mapOf = (value, valid) => Object.fromEntries(Object.entries(isMap(value) ? value : {}).filter(([key, entry]) => valid(entry, key)));
  // A time on record, or NaN. Only this form is one: Date.parse finds a year in nearly any words.
  const timeOf = text => (typeof text === 'string' ? Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z$/.exec(text)?.[0]) : Number.NaN);
  // An entry whose time cannot be read, or lies after the brief that wrote it, still says that a brief listed the
  // release. It stays as "before" that brief: no time is made up for it, and the Weekly counts it in no week (W90).
  const BEFORE = /^before /, listedAt = entry => timeOf(entry.replace(BEFORE, ''));
  function readEntries({shown, months}, time) {
    const entries = {shown: {}, months: {}};
    let damaged = !isMap(months);
    for (const [key, listed] of Object.entries(shown)) {
      const readable = listed === null || (typeof listed === 'string' && listedAt(listed) <= time);
      entries.shown[key] = readable ? listed : 'before ' + iso(time);
      damaged ||= !readable;
    }
    for (const [name, month] of Object.entries(isMap(months) ? months : {})) {
      if (MONTH.test(month)) entries.months[name] = month; else damaged = true;
    }
    return {...entries, damaged};
  }
  const recentDays = (days, now) => mapOf(days, (gaps, time) => now - timeOf(time) >= 0 && now - timeOf(time) < WEEKLY && Array.isArray(gaps) && gaps.every(name => typeof name === 'string'));
  async function readRecord({file, order}, {published, now, gap}) {
    const last = await published(file, 'Last published brief'), kept = last?.officialReleases?.memory;
    const written = Date.parse(last?.generatedAt), usable = written <= now, time = usable ? written : now - gap, since = timeOf(kept?.since);
    // A period that was still to come when that brief was written was never shown, and would hide its figure for good.
    const read = {days: recentDays(kept?.days, now), plans: mapOf(kept?.plans, plan => timeOf(plan) > 0), newest: mapOf(kept?.newest, at => typeof at === 'string' && endOf(at) - time <= EARLY)};
    if (usable && since <= time && isMap(kept.shown)) {
      const entries = readEntries(kept, time), skipped = now - time > gap + DAY / 2;
      return {...read, ...entries, last: time, since, doubt: Math.max(skipped ? now - gap : -Infinity, entries.damaged ? time : -Infinity)};
    }
    const first = usable && !last.officialReleases, rows = first && Array.isArray(last.economic) ? last.economic : [];
    const months = order.filter(row => row.fact).map(({name, fact}) => [name, rows.find(row => row?.factKey === fact)?.period]);
    return {...read, last: time, lost: !first, since: time, doubt: -Infinity, shown: {}, months: Object.fromEntries(months.filter(([, month]) => MONTH.test(month)))};
  }

  // ---- What is new ----
  // A period that ended this long before its release is no news either: an old release was given a new date (W83).
  function isNew({key, from, until, ended}, {since, shown, now}) {
    if (from > now || until < Math.max(since, now - REMEMBER) || from - ended > REMEMBER) return false;
    return shown[key] === undefined || now - timeOf(shown[key]) < RERUN;
  }

  // An entry leaves the record once its release is too old to come back.
  const remembered = ({shown, since}, now) =>
    Object.fromEntries(Object.entries(shown).filter(([, entry]) => now - (entry === null ? since : listedAt(entry)) < REMEMBER));
  // What came out before the list began goes on record as well. It is not this list's, whatever date it is given later.
  function settleOlder(events, {since, shown, now}) {
    for (const {key, placed, until, ended} of events) {
      const old = now - ended > REMEMBER;
      if (placed && until < since && !old) shown[key] ??= null;
    }
  }

  // What a reader would otherwise misread: an older release should have been in an earlier brief.
  // Nobody says whether a planned day was kept, so no brief is said to have missed what was planned for it (W90).
  function remark({key, from, until, planned}, {last, doubt, shown}) {
    if (known(shown[key])) return '';
    if (from < doubt) return ' (may repeat an earlier post)';
    return until <= last && !planned ? ' (missed by the last brief)' : '';
  }

  // What the brief publishes of a release. Without a page of the publisher's there is no evidence, so its figures are left
  // out, and the brief says why (W83). So is a text far longer than any publisher's summary.
  const LONGEST = 1000;
  function sentence({series, period, text, url}) {
    const named = [series.name, period].filter(Boolean).join(', ') + ': released';
    if (!url) return named + '. It came without a link to the publisher\'s own page, so its figures are left out.';
    return text && text.length <= LONGEST ? text : named + '; see the publisher\'s page for the figures.';
  }
  // published: the moment, or the day. Null: the publisher says neither, and only its plan is known.
  function itemOf(event, clock) {
    const {series, period, day, from, until, planned, url} = event, publisher = series.publisher ?? BUREAU, moment = from === until ? iso(from) : day;
    return {name: series.name, period, publisher,
      from: publisher + ', ' + (planned ? 'scheduled for ' : '') + shortDay(day) + remark(event, clock),
      published: planned ? null : moment, text: sentence(event), url};
  }

  // The publishers of whom `chosen` holds, each with the statistics that are meant where it does not hold of all.
  function namesOf(coverage, chosen) {
    return [...new Set(coverage.map(({publisher}) => publisher))].flatMap(publisher => {
      const all = coverage.filter(one => one.publisher === publisher), some = all.filter(({issue}) => chosen(issue));
      if (some.length === all.length) return [publisher];
      return some.length ? [publisher + ' (' + some.map(({part}) => part).join(', ') + ')'] : [];
    });
  }
  // One line for each kind of gap. What was not settled is named, with the reason, whoever else was read.
  function gapNotes(coverage) {
    const line = (words, chosen) => {
      const names = namesOf(coverage, chosen);
      return names.length ? [words + ': ' + names.join(', ') + '.'] : [];
    };
    const days = [...new Set(coverage.map(({issue}) => issue?.due).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return [...line('Not read', issue => issue?.kind === 'unread'),
      ...line('An earlier brief had a newer figure than today\'s answer', issue => issue?.kind === 'older'),
      ...line('Held until the hour of release has passed for certain', issue => issue?.kind === 'held'),
      ...days.flatMap(day => line('Due on ' + shortDay(day) + ', but not found at the publisher yet', issue => issue?.due === day)),
      ...line('A newer release may be missing, because the page does not say when it is due', issue => issue?.kind === 'open')];
  }

  // The outcome, and the lines under the list, the same in the post and on the page. quiet: every publisher was read and
  // settled, and none had a release. partial: none was found, and something is left open. failed: nobody could be read.
  function statusOf({items, coverage, notes}) {
    if (items.length) return 'delivered';
    if (coverage.every(({issue}) => issue?.kind === 'unread')) return 'failed';
    return notes.length ? 'partial' : 'quiet';
  }
  // checked: who was read and settled. gaps: who was not. The two name every publisher between them. pending: which of the
  // brief's own figures are concerned, and why. Until their release is settled they do not stand in the brief (W89), and
  // neither does any figure that is older than in an earlier one (W90).
  const pendingOf = (coverage, figures, record) => Object.fromEntries([...coverage.filter(({figure, issue}) => figure && issue).map(({figure, issue}) => [figure, issue.kind]),
    ...Object.keys(figures).filter(key => wentBack(key, figures, record)).map(key => [key, 'older'])]);
  function outcome({items, leftOut, coverage, figures, record}) {
    const checked = namesOf(coverage, issue => !issue), gaps = namesOf(coverage, Boolean), names = leftOut.map(({series}) => series.name), notes = gapNotes(coverage), pending = pendingOf(coverage, figures, record);
    if (names.length) notes.push('Left out, without a readable date or period: ' + [...new Set(names)].join('; ') + '.');
    if (record.lost || record.damaged) notes.push((record.lost ? 'The' : 'A part of the') + ' record of earlier briefs could not be read, so a release may be missing or repeated.');
    const status = statusOf({items, coverage, notes}), who = checked.length ? '. Checked: ' + checked.join(', ') + '.' : ' in what could be read.';
    if (status === 'failed') return {status, checked, gaps, pending, notes: ['None listed: no publisher could be read.'], items};
    const moving = ['BLS', 'Census Bureau'].filter(name => items.some(({publisher, url}) => url && publisher === name));
    if (moving.length) notes.push(moving.join(' and ') + ' links open the newest release.');
    const opening = {quiet: 'None' + who, partial: 'None found' + who}[status];
    return {status, checked, gaps, pending, notes: opening ? [opening, ...notes] : notes, items};
  }

  // The bureau's server is slow at times and quick a moment later: of 76 pages read on 30 December 2026, nine took more
  // than the 20 seconds a request may last. So a page that fails is asked once more while there is time.
  async function askTwice(ask, hasTime) {
    try { return await ask(); } catch (e) {
      if (!hasTime()) throw e;
      return ask();
    }
  }
  async function assemble({events, coverage, plans = {}}, {order, page, record, figures, text, fail, hasTime, now}) {
    const shown = remembered(record, now), clock = {...record, shown, now};
    // A publisher's list runs from the newest down, so of two entries for one release the first that is placed stands.
    const recent = events.filter(event => isNew(event, clock)).sort((a, b) => Number(b.placed) - Number(a.placed));
    const found = recent.filter((event, i) => recent.findIndex(({key}) => key === event.key) === i);
    for (const event of found) {
      const readPage = event.series.statement ?? page;
      if (!readPage || !event.placed || !event.url || !hasTime()) continue;
      try { readPage(await askTwice(() => text(event.url), hasTime), event); } catch (e) { fail(event.series.name + ' release', e); }
    }
    // A decision that moves the target range makes a range from before that day an old one (W90).
    for (const {moves, day} of found) if (moves && (record.newest.fedRange ?? '') < day) record.newest.fedRange = day;
    // Only now: with its exact time read, a release can prove older than the list.
    settleOlder(events, clock);
    const fresh = found.filter(event => isNew(event, clock)).sort((a, b) => order.indexOf(a.series) - order.indexOf(b.series));
    // What cannot be placed is named: day by day without a date, and once if only its period is missing.
    const listed = fresh.filter(({placed}) => placed), leftOut = fresh.filter(({placed, until}) => !placed && until >= record.last);
    const items = listed.map(event => itemOf(event, clock));

    for (const {key} of listed) shown[key] ??= iso(now);
    const settled = events.filter(({settles}) => settles).map(({series, settles}) => [series.name, settles]);
    const report = outcome({items, leftOut, coverage, figures, record}), open = [...report.gaps, ...new Set(leftOut.map(({series}) => series.name))];
    return {...report, memory: {since: iso(record.since), shown, months: {...record.months, ...Object.fromEntries(settled)}, days: {...record.days, [iso(now)]: open}, plans, newest: record.newest}};
  }

  // `text` reads an address and `published` a file of ours, `fail` records a source that could not be read, `hasTime`
  // guards the run's budget. `figures` are the brief's own, `listing` holds the bureau's newest releases. If anything
  // breaks, the record of earlier briefs is still carried on.
  async function gather(edition, {text, published, fail, hasTime, now, figures, listing = []}) {
    const {file, order, read, page, gap: gapAt} = EDITIONS[edition], gap = gapAt(now);
    const record = await readRecord({file, order}, {published, now, gap});
    try {
      return await assemble(await read({text, published, fail, hasTime, now, figures, listing, record}), {order, page, record, figures, text, fail, hasTime, now});
    } catch (e) {
      fail('Official releases', e);
      // Nothing is settled then, so every publisher is a gap, and the figures that wait for a release wait on.
      const unread = order.map(({publisher = BUREAU, figure}) => ({publisher, figure: publisher === BUREAU ? undefined : figure, issue: {kind: 'unread'}})), gaps = namesOf(unread, Boolean);
      return {status: 'failed', checked: [], gaps, pending: pendingOf(unread, figures, record), notes: ['None listed: this step did not finish.'], items: [],
        memory: {since: iso(record.since), shown: record.shown, months: record.months, days: {...record.days, [iso(now)]: gaps}, plans: record.plans, newest: record.newest}};
    }
  }

  return {gather, beaPage, BEA_PAGES};
})();
