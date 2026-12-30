// The Weekly (W80), on Sunday at 08:00 in Malaysia: what official publishers released in the seven days that ended
// yesterday, what comes next, and the AI's daily calls as long as a week still has any. It reads our own published
// files and the stored record, and asks no other site. It shows no market data.
const { published } = marketFetch(options => this.helpers.httpRequest(options));
const now = new Date(), inMalaysia = time => (Number.isFinite(time) ? new Date(time + 8 * 3600000).toISOString().slice(0, 10) : '');
const today = inMalaysia(now.getTime()), start = inMalaysia(now.getTime() - 7 * DAY_MS), end = inMalaysia(now.getTime() - DAY_MS), ahead = inMalaysia(now.getTime() + 6 * DAY_MS);
const ageOf = time => now.getTime() - Date.parse(time);
// The sentences whose condition holds, as notes.
const notesOf = (...pairs) => pairs.filter(([applies]) => applies).map(([, words]) => '<i>' + esc(words) + '</i>');
const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const weekday = at => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(at).getUTCDay()] + ' ' + MP_BRIEF.spoken(at, now);
const thisWeek = at => at >= start && at <= end;

// The record that each published brief keeps of the releases it listed: "GDP|3rd Quarter 2026, third estimate" and the
// time of that brief. A Federal Reserve event has the name of its page in place of a period. What the record cannot know
// is said below the list. China's last brief of a week is Friday's, 40 hours before this post.
function released(brief) {
  const { status, memory } = brief?.officialReleases ?? {}, age = ageOf(brief?.generatedAt), recent = age < 7 * DAY_MS;
  if (!memory?.shown || !recent) return ['<i>The list of this week\'s releases could not be read.</i>'];
  const listed = Object.entries(memory.shown).filter(([, time]) => time && thisWeek(inMalaysia(Date.parse(time)))).sort(([, a], [, b]) => a.localeCompare(b));
  const names = listed.map(([key]) => key.split('|')).map(([name, period]) => name + (/ \d{4}/.test(period) ? ' (' + period + ')' : ''));
  const dayOfBrief = time => MP_BRIEF.spoken(inMalaysia(Date.parse(time)), now);
  return [names.length ? 'Released: ' + names.map(esc).join(' · ') : 'None of the releases we follow came out.', ...notesOf(
    [ageOf(memory.since) < 7 * DAY_MS, 'The list began on ' + dayOfBrief(memory.since) + '.'],
    [age > 2 * DAY_MS, 'The last brief is of ' + dayOfBrief(brief.generatedAt) + ': a later release is missing here.'],
    [['partial', 'failed'].includes(status), 'The last brief could not read every publisher: a release may be missing here.'])];
}

// The calls of the week and what became of those that were due. The market's own change is not shown.
const MARK = { hit: '✅', miss: '❌', flat: '⚪ too flat to judge' };
function called({ calls, grades }) {
  const resultOf = new Map(grades.map(({ priorDate, result }) => [priorDate, result]));
  const lines = calls.filter(({ date }) => thisWeek(date)).map(({ date, sentiment }) => weekday(date) + ' ' + esc(sentiment || 'no verdict') + ' ' + (MARK[resultOf.get(date)] ?? '(not judged)'));
  return lines.length ? ['The AI\'s calls: ' + lines.join(' · ')] : [];
}

const editions = [['US', '🇺🇸 <b>US</b>', 'latest-us.json'], ['CN', '🇨🇳 <b>China</b>', 'latest-cn.json']], parts = [];
for (const [edition, title, file] of editions) {
  const kept = MP_BRIEF.stored(edition, $getWorkflowStaticData);
  const record = kept.grades.length ? ['🎯 ' + esc(MP_BRIEF.record({ grades: kept.grades, now }).text)] : [];
  parts.push([title, ...released(await published(file, 'Last published brief')), ...called(kept), ...record].join('\n'));
}

// The next seven days on our calendar of official dates. An event without an hour, such as a meeting, has its own day.
// A weekly job of ours brings the file up to date: one of more than ten days has missed its turn.
const calendar = await published('calendar.json', 'Release calendar'), events = Array.isArray(calendar?.events) ? calendar.events : [];
const coming = events.map(event => ({ ...event, day: event.utc ? inMalaysia(Date.parse(event.utc)) : event.date }))
  .filter(({ day }) => day >= today && day <= ahead).sort((a, b) => a.day.localeCompare(b.day))
  .map(({ day, name, region }) => weekday(day) + ': ' + esc(name) + (region === 'CN' ? ' (China)' : ' (US)'));
if (events.length && !coming.length) coming.push('Our calendar lists none of the releases we follow.');
const notes = notesOf(...(calendar?.notices ?? []).map(note => [true, note]), [!events.length, 'Our calendar could not be read.'],
  [ageOf(calendar?.generatedAt) > 10 * DAY_MS, 'Our calendar is of ' + MP_BRIEF.spoken(inMalaysia(Date.parse(calendar?.generatedAt)), now) + ': a date may be missing or have moved.']);

const message = [
  '📅 <b>MoatPillar Weekly</b> · ' + MP_BRIEF.spoken(start, now) + ' to ' + MP_BRIEF.spoken(end, now) + ' · <i>' + MP_PHASE.LABEL + '</i>',
  ...parts,
  ['🗓️ <b>Coming up</b> · <i>days in Malaysia</i>', ...coming, ...notes].join('\n'),
  '📖 Each release with its link, and every daily brief: <a href="' + MP_LINKS.DASHBOARD + '">Dashboard</a>\n<i>Information only, not financial advice.</i>',
].join('\n\n');

// Addresses for the Dashboard, Feedback and Share buttons under the post.
return [{ json: { message, links: MP_LINKS.forPost('weekly', end) } }];
