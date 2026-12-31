// The gate for a brief of official figures (schema 3, W80). A file carries its figures twice: as numbers with their dates,
// and in the words that readers see. The gate checks the numbers against the definition of each figure, writes the words
// again with the code that wrote the post, and lets the file through only if both are the same (W89). So a label, a unit,
// a period or a credit cannot part from its figure, and nothing outside the definitions can be shown.
import MP_BRIEF from '../../src/n8n/brief-sections.js';
import MP_SOURCES from '../../src/n8n/source-credits.js';
import { checksInto, heading, isoDate, officialReleases, record } from './dashboard-checks.mjs';

// Whose words a file may have. A change of the two files above is merged before the live workflow has it, and until then
// each day's file still has the former words. For that time a copy of the former code stands here as a second entry, and
// it goes once the workflow has the new one (docs/ARCHITECTURE.md, "Changing what a brief says").
const WRITERS = [{ brief: MP_BRIEF, sources: MP_SOURCES }];
const FIELDS = ['schemaVersion', 'edition', 'generatedAt', 'dateLabel', 'phase', 'health', 'figures', 'sections', 'officialReleases', 'trackRecord', 'history', 'credits'];
const WRITTEN = ['dateLabel', 'health', 'figures', 'sections', 'credits'];

const count = value => Number.isInteger(value) && value >= 0 && value <= 100;
const dayOrNone = value => value === '' || isoDate(value);

function trackRecord(entry, { fail, object, keys }) {
  if (!object(entry, 'trackRecord')) return;
  keys(entry, ['status', 'since', 'upTo', 'hits', 'misses', 'flat'], 'trackRecord');
  if (entry.status !== 'paused') fail('trackRecord.status', 'must be paused');
  for (const name of ['since', 'upTo']) if (!dayOrNone(entry[name])) fail(`trackRecord.${name}`, 'must be an empty string or an ISO date');
  for (const name of ['hits', 'misses', 'flat']) if (!count(entry[name])) fail(`trackRecord.${name}`, 'must be a number of calls');
}
function history(calls, { fail, object, text, keys }) {
  if (!Array.isArray(calls) || calls.length > 30) { fail('history', 'must be a list of at most 30 calls'); return; }
  calls.forEach((call, i) => {
    const path = `history[${i}]`;
    if (!object(call, path)) return;
    keys(call, ['date', 'sentiment', 'result'], path);
    if (!isoDate(call.date)) fail(`${path}.date`, 'must be a date');
    text(call.sentiment, `${path}.sentiment`, 50);
    if (!['hit', 'miss', 'flat', null].includes(call.result)) fail(`${path}.result`, 'must be hit, miss, flat or null');
  });
}
// "Census Bureau, Dec 23": who released it, and the day on which it came out there. "BLS, scheduled for Jan 8": the day
// for which it was planned, where nobody says when it came out. An earlier post may have had it. That the last brief
// missed it can be said only of a day that the publisher names.
const ZONES = { US: 'America/New_York', CN: 'Asia/Shanghai' }, REPEATED = ' (may repeat an earlier post)', MISSED = ' (missed by the last brief)';
function hasByline({ from, publisher, published }, edition) {
  const [planned] = /scheduled for [A-Z][a-z]{2} \d{1,2}(?= \(|$)/.exec(from) ?? [], timeZone = isoDate(published) ? 'UTC' : ZONES[edition];
  if (published === null) return !!planned && ['', REPEATED].some(remark => from === publisher + ', ' + planned + remark);
  const day = new Date(published).toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric' });
  return ['', REPEATED, MISSED].some(remark => from === publisher + ', ' + day + remark);
}
// Each release is one of a publisher that this edition may list, and was out when the brief was written.
function releases(list, { edition, generatedAt }, checks) {
  officialReleases(list, checks, { ofFigures: true });
  const publishers = Object.hasOwn(ZONES, edition) ? MP_SOURCES.releasedBy(edition) : [];
  for (const [i, item] of (Array.isArray(list?.items) ? list.items : []).entries()) {
    if (!publishers.includes(item?.publisher)) checks.fail(`officialReleases.items[${i}].publisher`, 'is none whose releases this brief may list');
    else if (!hasByline(item, edition)) checks.fail(`officialReleases.items[${i}].from`, 'must name its publisher and its day');
    if (Date.parse(item?.published) > Date.parse(generatedAt)) checks.fail(`officialReleases.items[${i}].published`, 'must not be later than the brief');
  }
}
// The next brief may not go back behind a figure of this one, so its period is on record (W90).
function newest(figures, memory, { fail }) {
  if (!record(figures) || !record(memory?.newest)) return;
  for (const [key, figure] of Object.entries(figures)) if (memory.newest[key] !== figure?.at) fail(`officialReleases.memory.newest.${key}`, 'must be the period of the figure');
}

// What the brief's own code writes from the numbers, the releases and the record of a file.
function rewritten({ edition, generatedAt, figures: given, officialReleases: list, trackRecord: calls }, { brief, sources }) {
  const now = new Date(generatedAt), { figures, health } = brief.settled(edition, { figures: given, releases: list, status: 'OK' }, now);
  return { dateLabel: brief.dateLabel(now), health, figures, sections: brief.sections(edition, { figures, calls, now }), credits: sources.credited(edition, { figures, releases: list, now }) };
}
// Where the file differs from it, with the path of each place.
function compareLists(given, wanted, path, fail) {
  if (given.length !== wanted.length) fail(path, `must have ${wanted.length} entries`);
  wanted.slice(0, given.length).forEach((entry, i) => compare(given[i], entry, `${path}[${i}]`, fail));
}
function compareFields(given, wanted, path, fail) {
  for (const key of Object.keys(wanted)) {
    if (Object.hasOwn(given, key)) compare(given[key], wanted[key], `${path}.${key}`, fail);
    else fail(`${path}.${key}`, 'required');
  }
  for (const key of Object.keys(given)) if (!Object.hasOwn(wanted, key)) fail(`${path}.${key}`, 'does not belong here');
}
const kindOf = value => (Array.isArray(value) ? 'list' : typeof value);
function compare(given, wanted, path, fail) {
  const kind = kindOf(wanted), alike = given !== null && kindOf(given) === kind;
  if (alike && kind === 'list') compareLists(given, wanted, path, fail);
  else if (alike && kind === 'object') compareFields(given, wanted, path, fail);
  else if (given !== wanted) fail(path, `must be ${JSON.stringify(wanted)}`);
}
function differences(data, writer) {
  const wanted = rewritten(data, writer), errors = [];
  for (const name of WRITTEN) compare(data[name], wanted[name], name, checksInto(errors).fail);
  return errors;
}

export function validateBrief(data, { edition, now = Date.now(), writers = WRITERS } = {}) {
  const errors = [], checks = checksInto(errors), { fail, object, keys } = checks;
  if (object(data, 'payload')) {
    keys(data, FIELDS, 'payload');
    if (data.schemaVersion !== 3) fail('schemaVersion', 'must be 3');
    if (data.phase !== 'beta') fail('phase', 'must be beta');
    heading(data, { edition, now }, checks);
    if (!record(data.figures) || !Object.keys(data.figures).length) fail('figures', 'must hold at least one figure');
    releases(data.officialReleases, data, checks);
    trackRecord(data.trackRecord, checks);
    history(data.history, checks);
    // Only a file of the right shape can be written again. The first writer is the present one: its answer is reported.
    if (!errors.length) {
      const answers = writers.map(writer => differences(data, writer));
      if (answers.every(found => found.length)) errors.push(...answers[0]);
    }
    newest(data.figures, data.officialReleases?.memory, checks);
  }
  return { ok: errors.length === 0, errors, warnings: [], mode: 'schema-v3' };
}
