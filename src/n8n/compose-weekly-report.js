// The Weekly (W80), on Sunday at 08:00 in Malaysia: the official releases that our briefs of the last seven days listed
// for the first time, what those briefs could not check, what comes next, and the AI's daily calls as long as a week
// still has any. It reads our own published files and the stored record, and asks no other site. It shows no market data.
const { published } = marketFetch(options => this.helpers.httpRequest(options));
const now = new Date(), inMalaysia = time => (Number.isFinite(time) ? new Date(time + 8 * 3600000).toISOString().slice(0, 10) : ''), malaysianDay = time => inMalaysia(Date.parse(time));
const week = [7, 6, 5, 4, 3, 2, 1].map(ago => inMalaysia(now.getTime() - ago * DAY_MS)), start = week[0], end = week[6];
const today = inMalaysia(now.getTime()), ahead = inMalaysia(now.getTime() + 6 * DAY_MS);
// How long ago one of our files was made. One from after this moment is no evidence for this week (W90).
const ageOf = file => now.getTime() - Date.parse(file?.generatedAt);
// The sentences whose condition holds, as notes.
const notesOf = (...pairs) => pairs.filter(([applies]) => applies).map(([, words]) => '<i>' + esc(words) + '</i>');
const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const weekdayOf = at => new Date(at).getUTCDay();
const weekday = at => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekdayOf(at)] + ' ' + MP_BRIEF.spoken(at, now);
const thisWeek = at => at >= start && at <= end;
// "Dec 28, Dec 29 and Dec 30"
const namesOf = days => days.map(day => MP_BRIEF.spoken(day, now)).join(', ').replace(/, ([^,]*)$/, ' and $1');

// The record that each published brief keeps of the releases it listed: "GDP|3rd Quarter 2026, third estimate" and the
// time of that brief. A Federal Reserve event has the name of its page in place of a period. That time is the brief's:
// a release of an earlier week can be first listed in this one, so nothing here says when it came out (W89). Where the
// record has lost the time, it says "before" and the time of a later brief. That is no listing of this week (W90).
const BEFORE = 'before ';
function namesListed(shown, inWeek) {
  const entries = Object.entries(shown).filter(([, time]) => typeof time === 'string' && inWeek(time)).sort(([, a], [, b]) => a.localeCompare(b));
  return entries.map(([key]) => key.split('|')).map(([name, period]) => name + (/ \d{4}/.test(period) ? ' (' + period + ')' : '')).join(' · ');
}
function firstListed(shown) {
  const names = namesListed(shown, time => !time.startsWith(BEFORE) && thisWeek(malaysianDay(time)));
  return names ? 'First listed in our briefs this week: ' + esc(names) : 'No items recorded in the briefs we could check.';
}
const timeLost = shown => namesListed(shown, time => time.startsWith(BEFORE) && thisWeek(malaysianDay(time.slice(BEFORE.length))));
// The days of this week's briefs, each with what its last brief left open. A file without this record knows only its own.
function briefDays({ generatedAt, officialReleases: { status, gaps, memory } }) {
  const own = gaps ?? (['partial', 'failed'].includes(status) ? ['one or more publishers'] : []);
  const entries = Object.entries(memory.days ?? { [generatedAt]: own }).sort(([a], [b]) => a.localeCompare(b));
  return new Map(entries.map(([time, open]) => [malaysianDay(time), Array.isArray(open) ? open : []]).filter(([day]) => thisWeek(day)));
}
function gapsIn(days) {
  const all = [...days.values()].flat(), openOn = gap => [...days.keys()].filter(day => days.get(day).includes(gap));
  const named = [...new Set(all)].map(gap => [gap, openOn(gap)]).map(([gap, on]) => gap + (on.length > 1 && on.length === days.size ? ' in every brief' : ' on ' + namesOf(on)));
  return named.length ? 'Gaps in our checks: ' + named.join('; ') + '. A release may be missing here or listed late.' : '';
}
// The US has a brief every day, and China on weekdays. The list begins with the brief after `since`. A file that keeps no
// days proves only that no brief came after its own.
const HAS_BRIEF = { US: () => true, CN: day => ![0, 6].includes(weekdayOf(day)) };
function releases(edition, brief) {
  const { memory } = brief?.officialReleases ?? {}, recent = ageOf(brief) >= 0 && ageOf(brief) < 7 * DAY_MS;
  if (!memory?.shown || !recent) return ['<i>The list of this week\'s releases could not be read.</i>'];
  const since = malaysianDay(memory.since), known = memory.days ? since : malaysianDay(brief.generatedAt), days = briefDays(brief), gaps = gapsIn(days);
  const without = week.filter(day => HAS_BRIEF[edition](day) && day > known && !days.has(day)), lost = timeLost(memory.shown);
  return [firstListed(memory.shown), ...notesOf([thisWeek(since), 'The list begins after our brief of ' + MP_BRIEF.spoken(since, now) + '.'],
    [lost, 'Our record has lost when these were first listed: ' + lost + '.'], [gaps, gaps],
    [without.length, 'No brief on record for ' + namesOf(without) + '.'])];
}

// The calls of the week, what became of those that were due, and the score up to its last day: what was judged after it
// belongs to the next one (W90). The market's own change is not shown. A week without a call says nothing of calls: the
// page keeps the record.
const MARK = { hit: '✅', miss: '❌', flat: '⚪ too flat to judge' };
function called({ calls, grades: all }) {
  const grades = all.filter(({ scoredDate }) => (scoredDate ?? '') <= end), resultOf = new Map(grades.map(({ priorDate, result }) => [priorDate, result]));
  const lines = calls.filter(({ date }) => thisWeek(date)).map(({ date, sentiment }) => weekday(date) + ' ' + esc(sentiment || 'no verdict') + ' ' + (MARK[resultOf.get(date)] ?? '(not judged)'));
  const score = grades.length ? ['🎯 ' + esc(MP_BRIEF.record({ calls: MP_BRIEF.summary(grades), now }).text)] : [];
  return lines.length ? ['The AI\'s calls: ' + lines.join(' · '), ...score] : [];
}

const editions = [['US', '🇺🇸 <b>US</b>', 'latest-us.json'], ['CN', '🇨🇳 <b>China</b>', 'latest-cn.json']], parts = [];
for (const [edition, title, file] of editions) {
  const kept = MP_BRIEF.stored(edition, $getWorkflowStaticData);
  parts.push([title, ...releases(edition, await published(file, 'Last published brief')), ...called(kept)].join('\n'));
}

// The next seven days on our calendar of official dates. An event without an hour, such as a meeting, has its own day.
// A weekly job of ours brings the file up to date: one of more than ten days has missed its turn.
const file = await published('calendar.json', 'Release calendar'), calendar = ageOf(file) >= 0 ? file : null, events = Array.isArray(calendar?.events) ? calendar.events : [];
const coming = events.map(event => ({ ...event, day: event.utc ? inMalaysia(Date.parse(event.utc)) : event.date }))
  .filter(({ day }) => day >= today && day <= ahead).sort((a, b) => a.day.localeCompare(b.day))
  .map(({ day, name, region }) => weekday(day) + ': ' + esc(name) + (region === 'CN' ? ' (China)' : ' (US)'));
if (events.length && !coming.length) coming.push('Our calendar lists none of the releases we follow.');
const notes = notesOf(...(calendar?.notices ?? []).map(note => [true, note]), [!events.length, 'Our calendar could not be read.'],
  [ageOf(calendar) > 10 * DAY_MS, 'Our calendar is of ' + MP_BRIEF.spoken(malaysianDay(calendar?.generatedAt), now) + ': a date may be missing or have moved.']);

const message = [
  '📅 <b>MoatPillar Weekly</b> · ' + MP_BRIEF.spoken(start, now) + ' to ' + MP_BRIEF.spoken(end, now) + ' · <i>' + MP_PHASE.LABEL + '</i>',
  ...parts,
  ['🗓️ <b>Coming up</b> · <i>scheduled, by the day in Malaysia</i>', ...coming, ...notes].join('\n'),
  '📖 The latest daily briefs, with their sources: <a href="' + MP_LINKS.DASHBOARD + '">Dashboard</a>\n<i>Information only, not financial advice.</i>',
].join('\n\n');

// Addresses for the Dashboard, Feedback and Share buttons under the post.
return [{ json: { message, links: MP_LINKS.forPost('weekly', end) } }];
