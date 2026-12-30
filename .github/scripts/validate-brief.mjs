// The gate for a brief of official figures (schema 3, W80). The published file may hold what is listed here and nothing
// else. Each figure stands beside the credit that its publisher asks for. A new figure needs that publisher's
// permission first (CREDITS.md), and then its line in this list.
import { checksInto, heading, httpUrl, isoDate, nonempty, officialReleases } from './dashboard-checks.mjs';

const FED = 'Federal Reserve', BEA = 'US Bureau of Economic Analysis', BLS = 'US Bureau of Labor Statistics', WORLD_BANK = 'World Bank',
  BUREAU = 'National Bureau of Statistics of China (www.stats.gov.cn)';
const FIGURES = {
  US: [['rates', /^(?:10Y|2Y|Curve)$/, 'US Treasury'], ['rates', /^Fed$/, FED], ['markets', /^US dollar, Fed index$/, FED],
    ['markets', /^(?:Gold|Oil WTI), [A-Z][a-z]+ average$/, WORLD_BANK], ['economy', /^GDP$/, BEA], ['economy', /^(?:Consumer prices|Unemployment)$/, BLS]],
  CN: [['rates', /^10Y government bond$/, '中华人民共和国财政部 (Ministry of Finance)'], ['markets', /^USD\/CNY$/, 'European Central Bank'],
    ['markets', /^Gold, [A-Z][a-z]+ average$/, WORLD_BANK], ['economy', /^(?:Consumer prices|Producer prices|Factory survey)$/, BUREAU], ['economy', /^(?:GDP|Unemployment)$/, WORLD_BANK]],
};
const STRESS_CREDIT = 'Office of Financial Research';
const RELEASED_BY = { [FED]: FED, BEA, BLS, 'Census Bureau': 'US Census Bureau', 'National Bureau of Statistics': BUREAU };
// Free pages where readers look up what a brief may not show.
const PAGES = { US: ['https://fred.stlouisfed.org/series/SP500', 'https://fred.stlouisfed.org/series/DJIA'],
  CN: ['https://www.sse.com.cn/', 'https://www.szse.cn/', 'https://www.csindex.com.cn/'] };
// The sections in their order, with what each one holds.
const SECTIONS = { rates: ['rows'], stress: ['day', 'value', 'text', 'ask'], markets: ['rows'], economy: ['rows', 'text?'], look: ['links', 'ask'], record: ['text'] };
// What a list above has for a name from the file. "constructor" and the like are no names of theirs.
const named = (list, name) => (typeof name === 'string' && Object.hasOwn(list, name) ? list[name] : undefined);

// The shared checks, with those that only this format needs.
function briefChecks(errors, edition) {
  const checks = checksInto(errors), { fail, object, text, keys } = checks;
  return {
    ...checks, edition, credits: new Set(),
    // The fields an object must have, and with a "?" those it may have.
    holds(value, path, fields) {
      if (!object(value, path)) return false;
      keys(value, fields.filter(field => !field.endsWith('?') || Object.hasOwn(value, field.slice(0, -1))).map(field => field.replace('?', '')), path);
      return true;
    },
    each(value, path, most, check) {
      if (!Array.isArray(value) || value.length > most) fail(path, `must be a list of at most ${most}`);
      else value.forEach((entry, i) => check(entry, `${path}[${i}]`));
    },
    texts(value, path, names, max = 300) { for (const name of names.filter(field => Object.hasOwn(value, field))) text(value[name], `${path}.${name}`, max); },
    address(value, path) { if (!httpUrl(value)) fail(path, 'must be an HTTP(S) URL without credentials'); },
    dayOrNone(value, path) { if (value !== '' && !isoDate(value)) fail(path, 'must be an empty string or an ISO date'); },
  };
}

function figure(entry, path, section, { holds, texts, fail, edition, credits }) {
  if (!holds(entry, path, ['label', 'value', 'name?', 'change?', 'note?', 'text?'])) return;
  texts(entry, path, ['label', 'value', 'name', 'note', 'text']);
  const known = named(FIGURES, edition)?.find(([id, label]) => id === section && label.test(entry.label));
  if (!known) fail(`${path}.label`, 'is no figure that this brief may show');
  else if (!credits.has(known[2])) fail(`${path}.label`, `must credit ${known[2]}`);
  if (!/\d/.test(entry.value)) fail(`${path}.value`, 'must be a figure');
  if (!nonempty(entry.note) && !nonempty(entry.text)) fail(path, 'must name its day or period');
  if (Object.hasOwn(entry, 'change') && !/^(?:[+-](?!0\.0+%)\d+\.\d+|0\.0+)%$/.test(entry.change)) fail(`${path}.change`, 'must be a change in percent, and zero has no sign');
}
function lookup(entry, path, { holds, text, texts, each, fail, edition }) {
  if (!holds(entry, path, ['lead', 'items'])) return;
  text(entry.lead, `${path}.lead`, 200);
  each(entry.items, `${path}.items`, 10, (item, at) => {
    if (!holds(item, at, ['name', 'url', 'of?'])) return;
    texts(item, at, ['name', 'of']);
    if (!named(PAGES, edition)?.includes(item.url)) fail(`${at}.url`, 'is no page that this brief may link to');
  });
}
function section(entry, path, brief) {
  const { holds, texts, each, fail, edition, credits } = brief, fields = named(SECTIONS, entry?.id);
  if (!fields) { fail(`${path}.id`, 'unknown section'); return; }
  holds(entry, path, ['id', 'icon', 'title', ...fields]);
  texts(entry, path, ['icon', 'title', 'day', 'value', 'text', 'ask'], 500);
  if (entry.id === 'stress' && (edition !== 'US' || !credits.has(STRESS_CREDIT))) fail(path, `belongs to the US brief and must credit ${STRESS_CREDIT}`);
  if (fields.includes('rows')) each(entry.rows, `${path}.rows`, 10, (row, at) => figure(row, at, entry.id, brief));
  if (fields.includes('links')) each(entry.links, `${path}.links`, 5, (line, at) => lookup(line, at, brief));
}
function credit(entry, path, { holds, texts, address, fail, credits }) {
  if (!holds(entry, path, ['name', 'url', 'note?', 'licence?', 'statement?'])) return;
  texts(entry, path, ['name', 'note', 'statement']);
  address(entry.url, `${path}.url`);
  if (Object.hasOwn(entry, 'licence') && holds(entry.licence, `${path}.licence`, ['name', 'url'])) {
    texts(entry.licence, `${path}.licence`, ['name']);
    address(entry.licence.url, `${path}.licence.url`);
  }
  if (credits.has(entry.name)) fail(`${path}.name`, 'duplicate');
  credits.add(entry.name);
}
function call(entry, path, { holds, text, fail }) {
  if (!holds(entry, path, ['date', 'sentiment', 'result'])) return;
  if (!isoDate(entry.date)) fail(`${path}.date`, 'must be a date');
  text(entry.sentiment, `${path}.sentiment`, 50);
  if (!['hit', 'miss', 'flat', null].includes(entry.result)) fail(`${path}.result`, 'must be hit, miss, flat or null');
}

// A brief names every figure that it lacks. An outage is never published.
function health(entry, { holds, strings, fail }) {
  if (!holds(entry, 'health', ['status', 'missing']) || !strings(entry.missing, 'health.missing')) return;
  if (entry.status !== (entry.missing.length ? 'DEGRADED' : 'OK')) fail('health.status', 'must be OK, or DEGRADED with what is missing');
}
function allSections(sections, brief) {
  brief.each(sections, 'sections', 10, (entry, path) => section(entry, path, brief));
  const ids = Array.isArray(sections) ? sections.map(entry => entry?.id) : [];
  if (ids.join() !== Object.keys(SECTIONS).filter(id => ids.includes(id)).join()) brief.fail('sections', 'must stand once each, in their order');
  if (!ids.some(id => ['rates', 'stress', 'markets', 'economy'].includes(id))) brief.fail('sections', 'must hold at least one figure');
}
function releases(list, brief) {
  officialReleases(list, brief, { ofFigures: true });
  for (const item of Array.isArray(list?.items) ? list.items : []) {
    if (!brief.credits.has(named(RELEASED_BY, item?.publisher))) brief.fail('credits', 'must name every publisher whose release is listed');
  }
}
function trackRecord(entry, { holds, dayOrNone, fail }) {
  if (!holds(entry, 'trackRecord', ['status', 'since', 'upTo'])) return;
  if (entry.status !== 'paused') fail('trackRecord.status', 'must be paused');
  dayOrNone(entry.since, 'trackRecord.since');
  dayOrNone(entry.upTo, 'trackRecord.upTo');
}

export function validateBrief(data, { edition, now = Date.now() } = {}) {
  const errors = [], brief = briefChecks(errors, data?.edition);
  if (brief.holds(data, 'payload', ['schemaVersion', 'edition', 'generatedAt', 'dateLabel', 'phase', 'health', 'sections', 'officialReleases', 'trackRecord', 'history', 'credits'])) {
    if (data.schemaVersion !== 3) brief.fail('schemaVersion', 'must be 3');
    if (data.phase !== 'beta') brief.fail('phase', 'must be beta');
    heading(data, { edition, now }, brief);
    health(data.health, brief);
    brief.each(data.credits, 'credits', 10, (entry, path) => credit(entry, path, brief));
    allSections(data.sections, brief);
    releases(data.officialReleases, brief);
    trackRecord(data.trackRecord, brief);
    brief.each(data.history, 'history', 30, (entry, path) => call(entry, path, brief));
  }
  return { ok: errors.length === 0, errors, warnings: [], mode: 'schema-v3' };
}
