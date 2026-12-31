// Checks that every published brief passes, whatever its format. They verify shape, not upstream truth.
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
export const nonempty = (value, max = 2000) => typeof value === 'string' && !!value.trim() && value.length <= max;
export const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'));
export const isoTime = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && !Number.isNaN(Date.parse(value));

export function httpUrl(value) {
  if (!nonempty(value, 4096) || /[\s<>"']/.test(value)) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

// The checks report into `errors`, each with the path of what is wrong.
export function checksInto(errors) {
  const fail = (path, message) => errors.push(`${path}: ${message}`);
  const object = (value, path) => record(value) || (fail(path, 'must be an object'), false);
  const text = (value, path, max) => nonempty(value, max) || (fail(path, 'must be a nonempty bounded string'), false);
  const keys = (value, allowed, path) => {
    for (const key of allowed) if (!Object.hasOwn(value, key)) fail(`${path}.${key}`, 'required');
    for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}.${key}`, 'unexpected field');
  };
  const strings = (value, path, min = 0, max = 100) => {
    if (!Array.isArray(value)) { fail(path, 'must be an array'); return false; }
    if (value.length < min || value.length > max) fail(path, `must have ${min}..${max} entries`);
    value.forEach((entry, i) => text(entry, `${path}[${i}]`, 500));
    if (new Set(value).size !== value.length) fail(path, 'duplicates are not allowed');
    return true;
  };
  return { fail, object, text, keys, strings };
}

// What every brief begins with: its edition, the time it was made and its date in words.
export function heading(data, { edition, now }, { fail, text }) {
  if (!['US', 'CN'].includes(data.edition)) fail('edition', 'must be US or CN');
  if (edition !== undefined && data.edition !== edition) fail('edition', 'does not match the expected filename edition');
  const timestamp = typeof data.generatedAt === 'string' ? Date.parse(data.generatedAt) : Number.NaN;
  if (!Number.isFinite(timestamp) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(data.generatedAt)
      || new Date(timestamp).toISOString().slice(0, 19) !== data.generatedAt.slice(0, 19)) fail('generatedAt', 'must be a real ISO UTC timestamp');
  else if (timestamp < Date.UTC(2020, 0, 1) || timestamp > Number(now) + 300_000) fail('generatedAt', 'outside supported range or more than five minutes in the future');
  text(data.dateLabel, 'dateLabel', 200);
}

// Selected official releases (W77): the outcome, who was read and settled, who was not, the lines under the list, the
// releases, and the record of what earlier briefs listed, which the next brief reads. In a brief of official figures (W80)
// also why some of its own figures wait for their release, what the briefs of the last days left open, what the labour
// department or China's bureau had planned, and the newest period of each figure so far.
function releaseItem(item, path, { fail, keys, object, text }, ofFigures) {
  if (!object(item, path)) return;
  keys(item, ['name', 'period', 'publisher', 'from', 'published', 'text', 'url'], path);
  for (const [name, max] of [['name', 100], ['publisher', 100], ['from', 200], ['text', 2000]]) text(item[name], `${path}.${name}`, max);
  if (item.period !== null) text(item.period, `${path}.period`, 100);
  // The labour department's data service does not say when a figure came out, and a planned day is not that (W90).
  if (ofFigures && item.publisher === 'BLS') {
    if (item.published !== null) fail(`${path}.published`, 'must be null, because the publisher does not say it');
  } else if (!isoDate(item.published) && !isoTime(item.published)) fail(`${path}.published`, 'must be a day or a time');
  if (item.url !== null && !httpUrl(item.url)) fail(`${path}.url`, 'must be null or an HTTP(S) URL without credentials');
}
// A map from names to values of one kind.
function entriesOf(map, path, max, valid, { fail, object }) {
  if (!object(map, path)) return;
  const entries = Object.entries(map);
  if (entries.length > max) fail(path, `at most ${max} entries are supported`);
  if (!entries.every(([key, value]) => nonempty(key, 300) && valid(value, key))) fail(path, 'holds an invalid entry');
}
function releaseMemory(memory, checks, ofFigures) {
  const path = 'officialReleases.memory', { fail, keys, object } = checks;
  if (!object(memory, path)) return;
  keys(memory, ['since', 'shown', 'months', ...(ofFigures ? ['days', 'plans', 'newest'] : [])], path);
  if (!isoTime(memory.since)) fail(`${path}.since`, 'must be a time');
  // A release that came out before the list began was never listed: null. Where the time of its brief was lost, it is
  // "before" the time of a later one.
  const listed = time => time === null || isoTime(ofFigures && typeof time === 'string' ? time.replace(/^before /, '') : time);
  entriesOf(memory.shown, `${path}.shown`, 200, listed, checks);
  entriesOf(memory.months, `${path}.months`, 10, month => nonempty(month, 20) && /^[A-Z][a-z]{2} \d{4}$/.test(month), checks);
  if (!ofFigures) return;
  entriesOf(memory.days, `${path}.days`, 40, (open, time) => isoTime(time) && Array.isArray(open) && open.length <= 20 && open.every(name => nonempty(name, 100)), checks);
  entriesOf(memory.plans, `${path}.plans`, 40, (time, release) => /\|\d{4}-\d{2}$/.test(release) && isoTime(time), checks);
  entriesOf(memory.newest, `${path}.newest`, 20, period => nonempty(period, 10) && /^\d{4}(?:-Q[1-4]|-\d{2}(?:-\d{2})?)?$/.test(period), checks);
}
export function officialReleases(releases, checks, { ofFigures = false } = {}) {
  const { fail, keys, strings, object } = checks;
  if (!object(releases, 'officialReleases')) return;
  keys(releases, ['status', 'checked', 'gaps', ...(ofFigures ? ['pending'] : []), 'notes', 'items', 'memory'], 'officialReleases');
  const lists = [strings(releases.checked, 'officialReleases.checked', 0, 10), strings(releases.gaps, 'officialReleases.gaps', 0, 10), strings(releases.notes, 'officialReleases.notes', 0, 10)];
  if (ofFigures) entriesOf(releases.pending, 'officialReleases.pending', 10, reason => ['unread', 'held', 'due', 'open', 'older'].includes(reason), checks);
  if (!lists.every(Boolean)) return;
  if (!Array.isArray(releases.items) || releases.items.length > 50) { fail('officialReleases.items', 'must be an array of at most 50 releases'); return; }
  releases.items.forEach((item, i) => releaseItem(item, `officialReleases.items[${i}]`, checks, ofFigures));
  // The outcome follows from the list, from who was read, and from whether anything is left open. A gap is no quiet day,
  // and a line under the list names it: its parts can stand on several, one for each day on which they were due (W90).
  // When nobody could be read, one line says it of all (W89).
  const { status, items, notes, checked, gaps } = releases, any = items.length > 0, lines = notes.length, read = checked.length > 0;
  const possible = { delivered: any && (read || gaps.length > 0), quiet: !any && read && !gaps.length && lines === 1, partial: !any && lines > 1 && (read || gaps.length > 0), failed: !any && !read && lines > 0 };
  const line = (publisher, part) => notes.some(note => String(note).includes(publisher) && String(note).includes(part));
  const named = gap => { const [publisher, parts = ''] = String(gap).replace(/\)$/, '').split(' ('); return parts.split(', ').every(part => line(publisher, part)); };
  if (possible[status] !== true) fail('officialReleases.status', 'must agree with the releases, the notes and who was read');
  if (checked.some(name => gaps.includes(name))) fail('officialReleases.gaps', 'names a publisher that was settled');
  if (status !== 'failed' && !gaps.every(named)) fail('officialReleases.gaps', 'must be named under the list');
  if (releases.memory !== null) releaseMemory(releases.memory, checks, ofFigures);
  else if (status !== 'failed') fail('officialReleases.memory', 'is needed by the next brief');
}
