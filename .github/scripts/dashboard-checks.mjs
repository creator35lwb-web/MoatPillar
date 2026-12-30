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

// Selected official releases (W77): the outcome, who was read, the lines under the list, the releases, and the record
// of what earlier briefs listed, which the next brief reads.
function releaseItem(item, path, { fail, keys, object, text }) {
  if (!object(item, path)) return;
  keys(item, ['name', 'period', 'publisher', 'from', 'published', 'text', 'url'], path);
  for (const [name, max] of [['name', 100], ['publisher', 100], ['from', 200], ['text', 2000]]) text(item[name], `${path}.${name}`, max);
  if (item.period !== null) text(item.period, `${path}.period`, 100);
  if (!isoDate(item.published) && !isoTime(item.published)) fail(`${path}.published`, 'must be a day or a time');
  if (item.url !== null && !httpUrl(item.url)) fail(`${path}.url`, 'must be null or an HTTP(S) URL without credentials');
}
function releaseMemory(memory, { fail, keys, object }) {
  const path = 'officialReleases.memory';
  if (!object(memory, path)) return;
  keys(memory, ['since', 'shown', 'months'], path);
  if (!isoTime(memory.since)) fail(`${path}.since`, 'must be a time');
  // A release that came out before the list began was never listed: null.
  for (const [name, max, valid] of [['shown', 200, time => time === null || isoTime(time)], ['months', 10, month => nonempty(month, 20) && /^[A-Z][a-z]{2} \d{4}$/.test(month)]]) {
    if (!object(memory[name], `${path}.${name}`)) continue;
    const entries = Object.entries(memory[name]);
    if (entries.length > max) fail(`${path}.${name}`, `at most ${max} entries are supported`);
    if (!entries.every(([key, value]) => nonempty(key, 300) && valid(value))) fail(`${path}.${name}`, 'holds an invalid entry');
  }
}
export function officialReleases(releases, checks) {
  const { fail, keys, strings, object } = checks;
  if (!object(releases, 'officialReleases')) return;
  keys(releases, ['status', 'checked', 'notes', 'items', 'memory'], 'officialReleases');
  const read = strings(releases.checked, 'officialReleases.checked', 0, 10) && releases.checked.length > 0;
  strings(releases.notes, 'officialReleases.notes', 0, 10);
  if (!Array.isArray(releases.items) || releases.items.length > 50) { fail('officialReleases.items', 'must be an array of at most 50 releases'); return; }
  releases.items.forEach((item, i) => releaseItem(item, `officialReleases.items[${i}]`, checks));
  // The outcome follows from the list, from who was read, and from whether anything is left open.
  const { status, items, notes } = releases, lines = Array.isArray(notes) ? notes.length : 0;
  const possible = { delivered: read && items.length > 0, quiet: read && !items.length && lines === 1, partial: read && !items.length && lines > 1, failed: !read && !items.length && lines > 0 };
  if (possible[status] !== true) fail('officialReleases.status', 'must agree with the releases, the notes and who was read');
  if (releases.memory !== null) releaseMemory(releases.memory, checks);
  else if (status !== 'failed') fail('officialReleases.memory', 'is needed by the next brief');
}
