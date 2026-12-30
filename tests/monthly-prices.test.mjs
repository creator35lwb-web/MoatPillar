import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32, deflateRawSync} from 'node:zlib';
import {PAGE, build, fileLink, newestPrices, readSheet, unzip} from '../scripts/build-monthly-prices.mjs';

// The job that copies the World Bank's monthly average prices of gold and oil (W80), on small spreadsheets of the bank's
// own shape with made-up prices.
const NOW = new Date('2026-12-07T02:50:00Z');
const DAY = 86400000;

// An .xlsx file is a zip. `stored` keeps the files as they are instead of packing them.
function zip(files, {stored = false} = {}) {
  const parts = [], directory = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const plain = Buffer.from(text), body = stored ? plain : deflateRawSync(plain), title = Buffer.from(name);
    const head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0);
    entry.writeUInt32LE(0x02014b50, 0);
    // The sizes in the file's own head may be missing: only the directory counts.
    for (const [buffer, start] of [[head, 0], [entry, 2]]) {
      buffer.writeUInt16LE(stored ? 0 : 8, start + 8);
      buffer.writeUInt32LE(crc32(plain), start + 14);
      buffer.writeUInt16LE(title.length, start + 26);
    }
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(plain.length, 24);
    entry.writeUInt32LE(at, 42);
    parts.push(head, title, body);
    directory.push(entry, title);
    at += head.length + title.length + body.length;
  }
  const end = Buffer.alloc(22), size = directory.reduce((sum, {length}) => sum + length, 0);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

// [month, gold, oil], the oldest first, as the sheet lists them. Texts stand in a list of their own and cells name them.
const MONTHS = [['2026M08', 3300, 70], ['2026M09', 3400, 75], ['2026M10', 3500, 82.25], ['2026M11', 3600, 80.5]];
function workbook(months = MONTHS, {gold = 'Gold', unit = '($/troy oz)', title = 'Monthly Prices', stored} = {}) {
  const strings = [], shared = text => {
    if (!strings.includes(text)) strings.push(text);
    return strings.indexOf(text);
  };
  const cell = (at, value) => (typeof value === 'number' ? `<c r="${at}" s="3"><v>${value}</v></c>` : `<c r="${at}" s="1" t="s"><v>${shared(value)}</v></c>`);
  const row = (number, cells) => `<row r="${number}">${Object.entries(cells).map(([column, value]) => (value === undefined ? `<c r="${column}${number}" s="2"/>` : cell(column + number, value))).join('')}</row>`;
  const sheet = '<worksheet><sheetData>' + [row(1, {A: 'World Bank Commodity Price Data (The Pink Sheet)'}), row(5, {A: undefined, B: 'Crude oil, average', E: 'Crude oil, WTI', BR: gold}),
    row(6, {A: undefined, B: '($/bbl)', E: '($/bbl)', BR: unit}), ...months.map(([month, ounce, barrel], i) => row(7 + i, {A: month, B: 1, E: barrel, BR: ounce}))].join('') + '</sheetData></worksheet>';
  return zip({
    'xl/workbook.xml': `<workbook><sheets><sheet name="AFOSHEET" sheetId="4" r:id="rId1"/><sheet name="${title}" sheetId="1" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId2" Type="t" Target="worksheets/sheet2.xml"/><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData/></worksheet>', 'xl/worksheets/sheet2.xml': sheet,
    // A text in two styles stands in two parts.
    'xl/sharedStrings.xml': `<sst count="9">${strings.map(text => (text === 'Crude oil, WTI' ? '<si><r><t xml:space="preserve">Crude oil, </t></r><r><rPr/><t>WTI</t></r></si>' : `<si><t>${text}</t></si>`)).join('')}</sst>`,
  }, {stored});
}
const FILE = 'https://thedocs.worldbank.org/en/doc/0123456789abcdef-0050012026/related/CMO-Historical-Data-Monthly.xlsx';
const page = (link = FILE) => `<a href="https://thedocs.worldbank.org/en/doc/x/related/CMO-Historical-Data-Annual.xlsx">Annual prices</a><a href="${link}">Monthly prices</a>`;

test('the newest month of gold and oil is read with the one before it, from a file of either form', () => {
  for (const stored of [false, true]) {
    assert.deepEqual(newestPrices(workbook(MONTHS, {stored}), NOW), {gold: {at: '2026-11', value: 3600, beforeAt: '2026-10', before: 3500, unit: 'US dollars a troy ounce'},
      oil: {at: '2026-11', value: 80.5, beforeAt: '2026-10', before: 82.25, unit: 'US dollars a barrel'}});
  }
  assert.equal(readSheet(unzip(workbook()), 'Monthly Prices')[5].E, 'Crude oil, WTI');
  // Around the turn of a year, and with a month whose price is not known yet.
  const january = newestPrices(workbook([['2026M11', 3600, 80.5], ['2026M12', 3650, 79], ['2027M01', '…', '…']]), new Date('2027-01-11T02:50:00Z'));
  assert.deepEqual([january.gold.at, january.gold.beforeAt], ['2026-12', '2026-11']);
});

test('any surprise in the spreadsheet ends with an error', () => {
  const changed = change => MONTHS.map(change);
  for (const [name, months, options, now = NOW] of [
    ['the column is gone', MONTHS, {gold: 'Silver'}], ['the column has another unit', MONTHS, {unit: '($/kg)'}], ['the sheet has another name', MONTHS, {title: 'Prices'}],
    ['a month is missing', MONTHS.filter(([month]) => month !== '2026M10')], ['only one month', MONTHS.slice(-1)], ['no month at all', []],
    ['a price doubles', changed(([month, gold, oil], i) => [month, i === 3 ? 7000 : gold, oil])], ['a price halves', changed(([month, gold, oil], i) => [month, gold, i === 3 ? 41.1 : oil])],
    ['gold and oil end in different months', changed(([month, gold, oil], i) => [month, gold, i === 3 ? 0 : oil])],
    ['the newest month is not over', MONTHS, {}, new Date('2026-11-30T02:50:00Z')], ['the newest month is old', MONTHS, {}, new Date('2027-03-01T02:50:00Z')],
  ]) assert.throws(() => newestPrices(workbook(months, options), now), Error, name);
  assert.equal(newestPrices(workbook(), new Date('2027-02-22T02:50:00Z')).gold.at, '2026-11', 'three months later it is still the newest');
  assert.throws(() => newestPrices(Buffer.from('<html>Service unavailable</html>'), NOW), /no spreadsheet/);
  assert.throws(() => newestPrices(zip({'readme.txt': 'x'}), NOW), /has no xl\/workbook\.xml/);
});

test('only the bank\'s own file is opened', () => {
  assert.equal(fileLink(page()), FILE);
  for (const link of ['http://thedocs.worldbank.org/en/doc/x/related/CMO-Historical-Data-Monthly.xlsx', 'https://example.org/CMO-Historical-Data-Monthly.xlsx',
    'https://thedocs.worldbank.org.example.org/doc/CMO-Historical-Data-Monthly.xlsx', 'https://thedocs.worldbank.org/en/doc/x/CMO-Pink-Sheet-December-2026.pdf']) assert.throws(() => fileLink(page(link)), /no link/, link);
});

test('the file names its source, and a published month is never replaced by an earlier one', async () => {
  const asked = [], get = months => async url => {
    asked.push(url);
    return url === PAGE ? Buffer.from(page()) : workbook(months);
  };
  const file = await build({get: get(MONTHS), now: NOW});
  assert.deepEqual(asked, [PAGE, FILE]);
  assert.deepEqual([file.schemaVersion, file.licence, file.sourceUrl, file.fileUrl], [1, 'CC BY 4.0', PAGE, FILE]);
  assert.match(file.source, /^World Bank, Commodity Price Data/);
  // The same month again may be corrected; an earlier one is a surprise.
  const corrected = MONTHS.map(([month, gold, oil]) => [month, gold + 1, oil]);
  assert.equal((await build({get: get(corrected), now: NOW, published: file})).prices.gold.value, 3601);
  await assert.rejects(build({get: get(MONTHS.slice(0, 3)), now: NOW, published: file}), /2026-10, and 2026-11 is published already/);
  await assert.rejects(build({get: async () => { throw new Error('HTTP 503'); }, now: NOW}), /503/);
});

test('the published file is one that the briefs can read', () => {
  const {schemaVersion, prices, licence, sourceUrl} = JSON.parse(readFileSync(new URL('../docs/data/monthly-prices.json', import.meta.url), 'utf8'));
  assert.deepEqual([schemaVersion, licence, sourceUrl, Object.keys(prices)], [1, 'CC BY 4.0', PAGE, ['gold', 'oil']]);
  const [gold, oil] = Object.values(prices);
  assert.deepEqual([gold.at, gold.beforeAt], [oil.at, oil.beforeAt]);
  assert.ok(Date.parse(gold.at + '-01T00:00:00Z') < Date.now() + DAY, 'no month to come');
  for (const {at, beforeAt, value, before} of [gold, oil]) {
    assert.equal(new Date(Date.parse(beforeAt + '-01T00:00:00Z') + 32 * DAY).toISOString().slice(0, 7), at);
    assert.ok(value > 0 && before > 0 && value / before > 0.5 && value / before < 2);
  }
});
