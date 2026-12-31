// Rebuilds docs/data/calendar.json from the offices that publish the figures (W31 step 6, W81):
//   - the Federal Reserve's meetings and BEA's GDP dates, read from their own pages;
//   - China's statistics bureau: the list of its yearly calendars, then the table of each year in the window;
//   - the BLS dates, copied by hand once a year into scripts/calendar-sources.json, because bls.gov turns automated
//     readers away. FRED is asked to confirm them, and nothing it answers is kept or shown.
// A source that cannot be read keeps its earlier entries, a date that cannot be read is left out, and the card says so.
// Nothing is invented. The FRED key comes from the environment and is never printed.
//
//   node scripts/build-calendar.mjs            dry run: prints what would change
//   node scripts/build-calendar.mjs --write    writes docs/data/calendar.json
//   node scripts/build-calendar.mjs --check    fails when someone has to look, see needsAttention()
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {localToUtc, zoneOffsetMinutes} from '../docs/dashboard-state.mjs';

const ROOT = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, ROOT), 'utf8');
const AGENT = 'MoatPillar calendar refresh (+https://github.com/creator35lwb-web/MoatPillar)';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const GROUPS = ['bls', 'bea', 'fomc', 'nbs'];
const pad = n => String(n).padStart(2, '0');
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const yearOf = iso => Number(iso.slice(0, 4));
const noon = iso => Date.parse(iso + 'T12:00:00Z');
// JavaScript reads 31 April as 1 May.
const isDay = iso => isoDate(iso) && Number.isFinite(noon(iso)) && new Date(noon(iso)).toISOString().startsWith(iso);
const weekdayOf = iso => WEEKDAYS[new Date(noon(iso)).getUTCDay()];
const shiftDays = (iso, days) => new Date(noon(iso) + days * 86400000).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((noon(to) - noon(from)) / 86400000);
const dayMonth = iso => Number(iso.slice(8)) + ' ' + MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3);
const instant = date => date.toISOString().replace('.000Z', 'Z');
const utcOf = (date, time, zone) => instant(localToUtc(date, time, zone));
const monthNumber = name => MONTHS.findIndex(month => month.slice(0, 3) === name.trim().slice(0, 3)) + 1;
const previousMonth = (y, m) => (m === 1 ? {year: y - 1, month: 12} : {year: y, month: m - 1});

// Tags are removed by one scan, so a hostile page cannot slow the run.
export function stripTags(html) {
  let out = '', inTag = false;
  for (const ch of String(html)) {
    if (ch === '<') { inTag = true; out += ' '; }
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out.replaceAll(/\s+/g, ' ').trim();
}

// ---- BLS: the dates copied by hand, each under the month its figure is for ----
export function eventsFromBls({releases, source, time, zone}) {
  return Object.entries(releases).flatMap(([slug, {name, dates}]) => Object.entries(dates).map(([month, date]) => ({
    id: `us-${slug}-${month}`, region: 'US', kind: 'release', name: `${name}, ${MONTHS[Number(month.slice(5)) - 1]}`,
    date, time, zone, utc: utcOf(date, time, zone), source: source.id,
  })));
}

// ---- BEA: {"Gross Domestic Product": {"release_dates": ["2027-01-28T13:30:00+00:00"]}} ----
// The titles are copied by hand from its schedule. A date BEA has moved since then has none and reads "GDP".
export function eventsFromBea(json, {release, zone, names, source}, today) {
  const stamps = json?.[release]?.release_dates;
  if (!Array.isArray(stamps)) throw new Error(`no dates for ${release}`);
  const instants = [...new Set(stamps.map(stamp => Date.parse(stamp)).filter(Number.isFinite))];
  const events = instants.map(ms => {
    const local = new Date(ms + zoneOffsetMinutes(zone, new Date(ms)) * 60000).toISOString(), date = local.slice(0, 10);
    return {id: `us-gdp-${date}`, region: 'US', kind: 'release', name: names[date] || 'GDP', date, time: local.slice(11, 16), zone,
      utc: instant(new Date(ms)), source: source.id};
  });
  if (!events.some(e => e.date >= today)) throw new Error('no coming GDP date');
  return events;
}

// ---- The Federal Reserve: a block a year, a row a meeting: "January" or "Apr/May", "26-27", a star for projections ----
const STRATEGY_MEETING = 'Monetary Policy Strategy Meeting';
function meetingName(starred, note) {
  if (note.includes(STRATEGY_MEETING)) return 'FOMC, ' + STRATEGY_MEETING;
  return starred ? 'FOMC meeting, with economic projections' : 'FOMC meeting';
}
function meetingFromRow(row) {
  // The split at the month's class leaves the rest of that tag in front: with its "<" back, it goes with the other tags.
  const [month = '', days = '', ...cells] = ('<' + row).split('</div>').map(stripTags);
  return {months: month.split('/').map(monthNumber), days: /^(\d{1,2})-(\d{1,2})(\*?)$/.exec(days),
    note: cells.slice(0, 5).join(' '), label: `${month} ${days}`};
}
export function eventsFromFed(html, {source}, today) {
  const events = [], warnings = [], parts = String(html).split(/(\d{4}) FOMC Meetings/);
  for (let i = 1; i < parts.length; i += 2) {
    const year = Number(parts[i]);
    if (year < yearOf(today)) continue;
    for (const row of parts[i + 1].split('fomc-meeting__month').slice(1)) {
      const {months, days, note, label} = meetingFromRow(row);
      if (!days || months.includes(0)) { warnings.push(`${year}: unreadable row "${label}"`); continue; }
      const date = `${year}-${pad(months[0])}-${pad(Number(days[1]))}`;
      events.push({id: `us-fomc-${date.slice(0, 7)}`, region: 'US', kind: 'meeting', name: meetingName(days[3], note),
        date, endDate: `${year}-${pad(months.at(-1))}-${pad(Number(days[2]))}`, allDay: true, zone: 'America/New_York', source: source.id});
    }
  }
  if (!events.some(e => e.endDate >= today)) throw new Error('no coming meeting');
  return {events, warnings};
}

// ---- NBS: one table a year, a row of dates per release ("19/Mon", "……" for none) followed by a row of times ----
// A row gives the figures of the month before (lag 1), only the survey of purchasing managers comes out in its own month.
const CN_ZONE = 'Asia/Shanghai';
const NBS_RULES = [
  // January's activity is not released in February (a note under the table says so), and March brings both months.
  {test: /^National Economic Performance$/, lag: 1, pause: 2, describe: (year, month) => (month % 3
    ? {id: `cn-activity-${year}-${pad(month)}`, name: `${month === 2 ? 'January and February' : MONTHS[month - 1]} activity data: output, investment, property, retail sales`}
    : {id: `cn-gdp-${year}-q${month / 3}`, name: `Q${month / 3} GDP and ${MONTHS[month - 1]} activity data`})},
  {test: /Consumer Price Index/, lag: 1, describe: (year, month) => ({id: `cn-cpi-${year}-${pad(month)}`, name: `CPI, ${MONTHS[month - 1]}`})},
  {test: /Producer Price Index/, lag: 1, describe: (year, month) => ({id: `cn-ppi-${year}-${pad(month)}`, name: `PPI, ${MONTHS[month - 1]}`})},
  // February is too short for its survey. March's cell then holds two dates, "1/Mon Note5 31/Wed", and the note says which is
  // February's: "The monthly report on the Purchasing Managers’ Index for February will be released on March 1."
  {test: /Purchasing Managers/, lag: 0, describe: (year, month) => ({id: `cn-pmi-${year}-${pad(month)}`, name: `Purchasing Managers’ Index, ${MONTHS[month - 1]}`}),
    moved: /Purchasing Managers[^.]{0,40} for ([A-Z][a-z]{2,8}) will be released on ([A-Z][a-z]{2,8}) (\d{1,2})\b/},
];
function movedReport(text, {moved}) {
  const [, report = '', month = '', day] = moved?.exec(text) ?? [], late = {report: monthNumber(report), month: monthNumber(month), day: Number(day)};
  return late.report && late.month === late.report + 1 ? late : {};
}
// One cell: its dates, each with the month it reports on. A date that cannot be read is left out. So is the whole cell when it
// carries a remark that is not understood.
function datesInCell(cell, {year, month, time, lag, moved}, doubt) {
  const words = cell.split(' '), marks = words.filter(word => /^Note\d{1,2}$/.test(word));
  if (words.some(word => !/[\d/]/.test(word)) || (marks.length && moved.month !== month)) { doubt(`"${cell}" has a remark that is not understood`); return []; }
  if (!/^\d{1,2}:\d{2}$/.test(time)) { doubt(`"${time}" is no time for "${cell}"`); return []; }
  const own = lag ? previousMonth(year, month) : {year, month};
  return words.filter(word => !marks.includes(word)).flatMap(word => {
    const [, day, weekday] = /^(\d{1,2})\/([A-Z][a-z]{2})$/.exec(word) ?? [], date = `${year}-${pad(month)}-${pad(Number(day))}`;
    if (!isDay(date) || weekdayOf(date) !== weekday) { doubt(`unreadable date "${word}" in ${MONTHS[month - 1]}`); return []; }
    const isLate = moved.month === month && moved.day === Number(day);
    return [{date, weekday, time: time.padStart(5, '0'), about: isLate ? {year, month: moved.report} : own}];
  });
}
// Two dates in one cell share its time, so there are as many times as cells.
function datesInRow(cells, timeCells, {year, rule, moved}, doubt) {
  const filled = cells.slice(2, 14).map((cell, index) => ({cell, month: index + 1})).filter(({cell}) => cell !== '……' && cell !== '');
  const times = timeCells.filter(Boolean);
  if (times.length !== filled.length) { doubt(`${filled.length} cells with a date, ${times.length} with a time`); return []; }
  return filled.flatMap(({cell, month}, i) => datesInCell(cell, {year, month, time: times[i], lag: rule.lag, moved}, doubt));
}
// The two price indexes come out on one morning and share a line, as long as the table says so.
function joinPrices(events) {
  const at = new Map(events.map(e => [e.id, e.utc]));
  return events.flatMap(e => {
    const [, index, month] = /^cn-(cpi|ppi)-(.+)$/.exec(e.id) ?? [];
    if (!index || at.get(`cn-${index === 'cpi' ? 'ppi' : 'cpi'}-${month}`) !== e.utc) return [e];
    return index === 'cpi' ? [{...e, id: `cn-cpi-ppi-${month}`, name: e.name.replace('CPI', 'CPI and PPI')}] : [];
  });
}
const nbsEvent = ({id, name}, {date, weekday, time}, source) =>
  ({id, region: 'CN', kind: 'release', name, date, weekday, time, zone: CN_ZONE, utc: utcOf(date, time, CN_ZONE), source});
// Every release owes one date a month. One without a date, or with two, is listed as unread, with the month it is due in.
export function eventsFromNbs(html, {year, source}) {
  const rows = String(html).split('</tr>').map(row => row.split(/<\/t[dh]>/).slice(0, -1).map(stripTags)), text = stripTags(html);
  const events = [], unread = [], warnings = [];
  for (const rule of NBS_RULES) {
    const at = rows.findIndex(cells => cells.length >= 14 && rule.test.test(cells[1])), [row = [], times = []] = at < 0 ? [] : rows.slice(at, at + 2);
    if (at < 0) warnings.push(`no row matches ${rule.test}`);
    const dates = datesInRow(row, times, {year, rule, moved: movedReport(text, rule)}, reason => { warnings.push(`${row[1]}: ${reason}`); });
    for (let due = 1; due <= 12; due += 1) {
      const about = rule.lag ? previousMonth(year, due) : {year, month: due}, release = rule.describe(about.year, about.month);
      const found = dates.filter(d => d.about.year === about.year && d.about.month === about.month);
      if (found.length === 1) events.push(nbsEvent(release, found[0], source.id));
      else if (found.length || due !== rule.pause) {
        unread.push({name: release.name, due: `${year}-${pad(due)}`});
        warnings.push(`${found.length || 'no'} dates for ${release.name}`);
      }
    }
  }
  return {events: joinPrices(events), warnings, unread};
}

// The bureau puts each year's calendar on a page of its own and lists them: {2026: "https://www.stats.gov.cn/…"}.
export function nbsCalendars(html, listUrl) {
  const found = {}, link = /href="([^"<>]{1,200})"[^<>]{0,200}>[^<>]{0,40}Press Release Calendar of NBS in (\d{4})/g;
  for (const [, href, year] of String(html).matchAll(link)) {
    const url = new URL(href, listUrl);
    if (url.origin === new URL(listUrl).origin) found[year] ??= url.href;
  }
  return found;
}

// ---- Assembly: what was read replaces a group; a group that could not be read keeps its entries and is named ----
const startOf = e => e.allDay ? localToUtc(e.date, '00:00', e.zone).toISOString() : (e.utc || utcOf(e.date, e.time, e.zone));
function unreadNotice({label}, since, today) {
  return `${label} could not be read on ${dayMonth(today)}. ` + (since ? `Its dates are from ${dayMonth(since)}.` : 'Its dates are missing.');
}
function groupState(group, {existing, fresh, today, config}) {
  const {id, label, name, url, retrievedAt} = config[group].source, known = existing?.sources?.[id]?.retrievedAt;
  const isRead = Array.isArray(fresh[group]), since = isRead ? retrievedAt || today : known;
  const previous = Array.isArray(existing?.events) ? existing.events : [];
  return {
    events: isRead ? fresh[group] : previous.filter(e => e.source === id),
    source: {name, url, ...(since ? {retrievedAt: since} : {})},
    notices: isRead ? [] : [unreadNotice({label}, since, today)],
  };
}
// A calendar that is still missing matters to a reader from four weeks before its year begins. What this reading did not find
// may still have been published, so the card speaks of the reading.
const missingNotices = (years, {label}, today) => years.filter(year => shiftDays(today, 28) >= `${year}-01-01`)
  .map(year => `On ${dayMonth(today)} we found no ${year} dates from ${label}.`);
function leftOutNotice(names, {label}) {
  if (!names.length) return [];
  if (names.length > 3) return [`${label}: ${names.length} releases are left out until their dates are checked.`];
  return [`Left out until its date is checked: ${names.join('; ')}.`];
}
export function assemble({existing, fresh, missingYears = [], held = [], unread = existing?.unread ?? [], today, config, now = new Date()}) {
  const floor = shiftDays(today, -7), horizon = shiftDays(today, config.horizonDays);
  const sources = {}, notices = [], events = new Map(), left = [];
  for (const group of GROUPS) {
    const state = groupState(group, {existing, fresh, today, config});
    sources[config[group].source.id] = state.source;
    notices.push(...state.notices);
    for (const e of state.events) {
      if (e.date < floor || e.date > horizon) continue;
      if (held.includes(e.id)) left.push(e.name);
      else events.set(e.id, e);
    }
  }
  const undated = unread.filter(({due}) => due >= floor.slice(0, 7) && due <= horizon.slice(0, 7));
  notices.push(...missingNotices(missingYears, config.nbs.source, today), ...leftOutNotice(left, config.bls.source),
    ...leftOutNotice(undated.map(({name}) => 'China’s ' + name), config.nbs.source));
  return {
    schemaVersion: 1,
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    note: 'Rebuilt by scripts/build-calendar.mjs from the offices listed under sources. date and time are the publisher’s local wall clock; '
      + 'utc is derived. A source that could not be read keeps its earlier entries, and notices says so. Nothing here predicts a figure.',
    sources,
    notices,
    held: left,
    unread: undated,
    events: [...events.values()].sort((a, b) => startOf(a).localeCompare(startOf(b))),
  };
}

// ---- The same checks the dashboard test applies to the committed file ----
export function validateCalendar(doc) {
  const problems = [];
  const check = (ok, message) => { if (!ok) problems.push(message); };
  check(doc?.schemaVersion === 1, 'schemaVersion must be 1');
  check(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(doc?.generatedAt || ''), 'generatedAt must be an ISO instant');
  check(Array.isArray(doc?.notices) && doc.notices.every(n => typeof n === 'string' && n.trim() && n.length <= 300), 'notices must be short texts');
  check(Array.isArray(doc?.unread) && doc.unread.every(({name, due}) => typeof name === 'string' && name.trim() && /^\d{4}-\d{2}$/.test(due || '')), 'unread must name releases and their months');
  for (const [id, source] of Object.entries(doc?.sources || {})) {
    check(/^[a-z0-9-]+$/.test(id) && typeof source?.name === 'string' && source.name.trim() && String(source?.url || '').startsWith('https://'), `source ${id} is incomplete`);
  }
  const ids = new Set();
  let previous = '';
  for (const e of doc?.events || []) {
    check(!ids.has(e.id), `duplicate id ${e.id}`); ids.add(e.id);
    check(['US', 'CN'].includes(e.region) && ['release', 'meeting'].includes(e.kind) && typeof e.name === 'string' && e.name.trim(), `${e.id}: region, kind or name`);
    check(isoDate(e.date) && ['America/New_York', 'Asia/Shanghai'].includes(e.zone) && doc.sources?.[e.source], `${e.id}: date, zone or source`);
    if (e.weekday) check(weekdayOf(e.date) === e.weekday, `${e.id}: weekday`);
    if (e.allDay) check(e.time === undefined && e.utc === undefined && isoDate(e.endDate) && e.endDate >= e.date, `${e.id}: all-day shape`);
    else check(/^\d{2}:\d{2}$/.test(e.time || '') && e.utc === utcOf(e.date, e.time, e.zone), `${e.id}: time or utc`);
    const start = startOf(e);
    check(start >= previous, `${e.id}: out of order`); previous = start;
  }
  if (problems.length) throw new Error('calendar invalid: ' + problems.join('; '));
  return true;
}

// ---- When someone has to look: the job turns red after the good entries are published ----
const LIVE_LIMIT_DAYS = 10;   // the job runs once a week: one missed read is 7 days, two are 14
const COPY_AGAIN_DAYS = 45;   // the official list for 2027 was out in October 2026
function staleSources(doc, config, today) {
  return ['bea', 'fomc', 'nbs'].flatMap(group => {
    const {id, label} = config[group].source, since = doc.sources?.[id]?.retrievedAt;
    if (since && daysBetween(since, today) <= LIVE_LIMIT_DAYS) return [];
    return [`${label} was last read ${since ? 'on ' + since : 'never'}.`];
  });
}
function endingCopies({releases, source}, today) {
  return Object.values(releases).flatMap(({name, dates}) => {
    const last = Object.values(dates).sort((a, b) => a.localeCompare(b)).at(-1);
    return daysBetween(today, last) < COPY_AGAIN_DAYS ? [`The copied dates of the ${name} end on ${last}: copy the next year's from ${source.url}.`] : [];
  });
}
// The bureau publishes about three times a month, and its calendars for 2023 to 2026 came out between 26 December and 6 January.
function emptyChina(doc, {source}, today) {
  const day = today.slice(5), until = shiftDays(today, 35);
  const quiet = day > '01-15' && day < '12-20' && !doc.events.some(e => e.source === source.id && e.date > today && e.date <= until);
  return quiet ? [`${source.label} has no date in the next five weeks.`] : [];
}
const untitled = (doc, {source}, today) => doc.events.filter(e => e.source === source.id && e.name === 'GDP' && e.date > today)
  .map(e => `${source.label} has a GDP date without a copied title, ${e.date}: see ${source.url}.`);
export function needsAttention(doc, config, today) {
  const held = (doc.held || []).map(name => `FRED does not confirm the date of this release: ${name}.`);
  const unread = (doc.unread || []).map(({name}) => `The table of ${config.nbs.source.label} has no readable date for this release: ${name}.`);
  return [...staleSources(doc, config, today), ...held, ...unread, ...endingCopies(config.bls, today), ...untitled(doc, config.bea, today),
    ...emptyChina(doc, config.nbs, today)];
}

// ---- Reading: two tries, and the key kept out of every message ----
const pause = ms => new Promise(done => { setTimeout(done, ms); });
const plain = message => String(message).replaceAll(/api_key=[^&\s]*/g, 'api_key=…').replaceAll('::', ': ').replaceAll(/\s+/g, ' ').slice(0, 220);
async function request(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetchImpl(url, {signal: controller.signal, headers: {'User-Agent': AGENT}});
    const body = await response.text();
    if (response.ok) return body;
    throw Object.assign(new Error('HTTP ' + response.status), {body, final: response.status < 500 && response.status !== 429});
  } finally { clearTimeout(timer); }
}
async function fetchText(url, {fetchImpl = globalThis.fetch, wait = pause} = {}) {
  try { return await request(url, fetchImpl); } catch (error) {
    if (error.final) throw error;
    await wait(20000);
    return request(url, fetchImpl);
  }
}
// One source: its events, or null when it could not be read.
async function readSource({label}, log, work) {
  try {
    const {events, warnings = [], ...rest} = await work();
    for (const warning of warnings) log(`${label}: ${plain(warning)}`);
    log(`${label}: ${events.length} dates`);
    return {events, ...rest};
  } catch (error) {
    log(`${label}: could not be read (${plain(error?.message || error)}); its earlier entries are kept`);
    return {events: null};
  }
}
async function readNbs({source}, today, horizonDays, net) {
  const calendars = nbsCalendars(await fetchText(source.url, net), source.url);
  if (!Object.keys(calendars).length) throw new Error('its list names no calendar');
  const events = [], warnings = [], unread = [], missingYears = [];
  for (let year = yearOf(shiftDays(today, -7)); year <= yearOf(shiftDays(today, horizonDays)); year += 1) {
    if (!calendars[year]) { missingYears.push(year); continue; }
    const table = eventsFromNbs(await fetchText(calendars[year], net), {year, source});
    if (!table.events.length) throw new Error(`no release rows found for ${year}`);
    events.push(...table.events); warnings.push(...table.warnings); unread.push(...table.unread);
  }
  return {events, warnings, unread, missingYears};
}

// ---- FRED confirms the BLS dates. What it answers is compared and forgotten ----
// A date of ours is in doubt when its list goes past it without naming it, or names another up to 20 days before it.
export function unconfirmed(ours, listed, today) {
  const last = listed.at(-1) || '', others = listed.filter(date => !ours.includes(date));
  return ours.filter(own => own >= today && !listed.includes(own)
    && (own <= last || others.some(date => date < own && daysBetween(date, own) <= 20)));
}
// FRED explains a refusal in its answer: {"error_code": 400, "error_message": "…"}.
function fredReason(error) {
  try { return `${error.message}, ${JSON.parse(error.body).error_message}`; } catch { return error?.message || String(error); }
}
async function fredDates(id, today, horizonDays, {key, ...net}) {
  const query = new URLSearchParams({release_id: id, include_release_dates_with_no_data: 'true', realtime_start: today,
    realtime_end: shiftDays(today, horizonDays), sort_order: 'asc', limit: '1000', file_type: 'json', api_key: key});
  const answer = JSON.parse(await fetchText('https://api.stlouisfed.org/fred/release/dates?' + query, net));
  if (!Array.isArray(answer?.release_dates)) throw new Error('no release_dates in the answer');
  return answer.release_dates.map(entry => entry?.date).filter(date => isoDate(date) && date >= today).sort((a, b) => a.localeCompare(b));
}
function confirmation(listed, doubtful) {
  if (doubtful.length) return 'does not confirm ' + doubtful.join(', ');
  return listed.length ? 'nothing against our dates up to ' + listed.at(-1) : 'lists no coming date yet';
}
export async function confirmBls({releases}, today, horizonDays, log, net) {
  if (!net.key) { log('FRED: no key, so the BLS dates are not confirmed in this run'); return []; }
  const held = [];
  for (const [slug, {name, fredId, dates}] of Object.entries(releases)) {
    try {
      const listed = await fredDates(fredId, today, horizonDays, net), doubtful = unconfirmed(Object.values(dates), listed, today);
      held.push(...Object.entries(dates).filter(([, date]) => doubtful.includes(date)).map(([month]) => `us-${slug}-${month}`));
      log(`FRED: ${name}: ${confirmation(listed, doubtful)}`);
    } catch (error) {
      log(`FRED: ${name}: could not be asked (${plain(fredReason(error).replaceAll(net.key, '…'))})`);
    }
  }
  return held;
}

export async function buildCalendar({config, existing, today, log = () => {}, key, now, ...net} = {}) {
  const {bls, bea, fomc, nbs, horizonDays} = config;
  const gdp = await readSource(bea.source, log, async () => ({events: eventsFromBea(JSON.parse(await fetchText(bea.data, net)), bea, today)}));
  const fed = await readSource(fomc.source, log, async () => eventsFromFed(await fetchText(fomc.source.url, net), fomc, today));
  const china = await readSource(nbs.source, log, () => readNbs(nbs, today, horizonDays, net));
  const held = await confirmBls(bls, today, horizonDays, log, {key, ...net});
  const doc = assemble({existing, fresh: {bls: eventsFromBls(bls), bea: gdp.events, fomc: fed.events, nbs: china.events},
    missingYears: china.missingYears, held, unread: china.unread, today, config, now});
  validateCalendar(doc);
  const before = new Set((existing?.events || []).map(e => e.id)), after = new Set(doc.events.map(e => e.id));
  log(`added: ${[...after].filter(id => !before.has(id)).join(', ') || 'none'}`);
  log(`removed: ${[...before].filter(id => !after.has(id)).join(', ') || 'none'}`);
  for (const notice of doc.notices) log(`notice on the card: ${notice}`);
  return doc;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const config = JSON.parse(read('scripts/calendar-sources.json'));
  const existing = JSON.parse(read('docs/data/calendar.json'));
  const today = new Date().toISOString().slice(0, 10);
  if (args.has('--check')) {
    const reasons = needsAttention(existing, config, today);
    for (const reason of reasons) console.log((process.env.GITHUB_ACTIONS ? '::error::' : '') + reason);
    if (reasons.length) process.exitCode = 1; else console.log('nothing to look at');
    return;
  }
  const doc = await buildCalendar({config, existing, today, log: line => console.log(line), key: process.env.FRED_API_KEY});
  const {generatedAt, ...content} = doc, {generatedAt: earlier, ...published} = existing;
  if (JSON.stringify(content) === JSON.stringify(published)) { console.log('calendar unchanged since ' + earlier); return; }
  if (args.has('--write')) {
    writeFileSync(new URL('docs/data/calendar.json', ROOT), JSON.stringify(doc, null, 2) + '\n');
    console.log('docs/data/calendar.json written: ' + doc.events.length + ' events, ' + generatedAt);
  } else console.log('dry run: ' + doc.events.length + ' events would be written (pass --write)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (error) {
    console.error(plain(error?.message || error));
    process.exitCode = 1;
  }
}
