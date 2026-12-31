// Readers for the US publishers (W80). Each takes the text of an answer and gives a figure with its day or period, or
// throws what is wrong with it, so that the brief names the figure as missing. No key.

// The Treasury's par yield curve, one month a request and one entry a business day. A maturity without a yield has an
// empty tag.
const TREASURY_URL = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=';
function treasuryDays(xml) {
  return xml.split('<entry>').slice(1).map(entry => {
    const tag = name => new RegExp('<d:' + name + '[^>]*>([^<]+)</d:' + name + '>').exec(entry)?.[1];
    return { at: tag('NEW_DATE')?.slice(0, 10), y2: decimal(tag('BC_2YEAR')), y10: decimal(tag('BC_10YEAR')) };
  }).filter(({ y2, y10 }) => Math.min(y2, y10) > 0 && Math.max(y2, y10) < 25);
}
// On the first days of a month its own list is still empty, and the month before has the newest yields.
async function treasuryYields(text, now) {
  const [year, month] = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'America/New_York' }).split('-').map(Number);
  const daysOf = async monthsBack => treasuryDays(await text(TREASURY_URL + new Date(Date.UTC(year, month - 1 - monthsBack)).toISOString().slice(0, 7).replace('-', '')));
  const days = await daysOf(0);
  return newest(days.length ? days : await daysOf(1), now, 7)[0];
}

// The Federal Reserve's list of its rate changes, by year: the day a change took effect, its size, and the new range.
const FED_RANGE_URL = 'https://www.federalreserve.gov/monetarypolicy/openmarket.htm';
function fedTargetRange(html) {
  for (const part of html.split('<h4>').slice(1)) {
    const [, year] = /^(\d{4})<\/h4>/.exec(part) ?? [];
    const changes = !year ? [] : part.split('</tr>').map(row => row.split('</td>').map(cell => stripTags(cell).trim()))
      .filter(cells => /^\d+\.\d\d[-–]\d+\.\d\d$/.test(cells[3])).map(([day, , , level]) => ({ at: dayOf(day, year), level }));
    if (!changes.length) continue;
    const [{ at, level }] = changes.sort((a, b) => b.at.localeCompare(a.at)), [low, high] = level.split(/[-–]/).map(end => usable(end, 0, 25));
    if (!(low < high && high - low <= 1)) throw new Error('no usable range: ' + level);
    return { at, low, high };
  }
  throw new Error('no rate change in the answer');
}

// The Federal Reserve's broad dollar index: the five days of a week, published on the Monday after it. A holiday reads
// "ND". The table's head names no year: a day that would lie after the release belongs to the year before.
const DOLLAR_URL = 'https://www.federalreserve.gov/releases/h10/current/';
function fedDollarIndex(html, now) {
  const [, released, year] = /class="dates">Release Date: ([A-Z][a-z]+ \d{1,2}), (\d{4})/.exec(html) ?? [];
  const release = dayOf(released, year), row = html.split('1) BROAD')[1]?.split('</tr>')[0] ?? '';
  const values = Object.fromEntries([...row.matchAll(/<td headers="(a\d) [^"]*">([^<]*)</g)].map(([, column, value]) => [column, decimal(value)]));
  const days = [...html.matchAll(/<th id="(a\d)">\s*([A-Z][a-z]{2}\. \d{1,2})\s*</g)].map(([, column, day]) => {
    const at = dayOf(day, year);
    return { at: at > release ? dayOf(day, year - 1) : at, value: values[column] };
  });
  return withBefore(...newest(days.filter(({ value }) => value > 20 && value < 500), now, 16));
}

// The Office of Financial Research's stress index: every day since 2000, the newest last. Zero is its historical norm.
const STRESS_URL = 'https://www.financialresearch.gov/financial-stress-index/data/fsi.csv';
function stressIndex(csv, now) {
  const lines = csv.trim().split(/\r?\n/);
  if (!lines[0].startsWith('Date,OFR FSI,')) throw new Error('the table has other columns');
  const days = lines.slice(-20).map(line => line.split(',')).map(([at, value]) => ({ at, value: decimal(value) }));
  const [{ at, value }] = newest(days.filter(day => Math.abs(day.value) < 100), now, 14);
  return { at, value };
}

// GDP from its page at the Bureau of Economic Analysis: the change on the quarter before, as a yearly rate. The page has
// it twice, on a tile ("Q3 2026 (3rd)", "+4.3%") and in the release's words. If the two differ, neither is used. The
// release's title names the quarter as well, and which estimate it is ("3rd Quarter 2026, third estimate"). A tile can
// still be the one of the estimate before (W90). So its label has to be that estimate's. Where it has none that we know,
// the release's words have to give the same rate, and no other estimate. `page` is the release's own address, which stays
// when a newer one takes its place.
const GDP_LABELS = { adv: 'advance', ini: 'initial', '2nd': 'second', upd: 'updated', '3rd': 'third' };
function growthOf({ period, tile: [name, value] = [], text, link }) {
  const [, quarter, year, label] = /^Q([1-4]) (\d{4})\b(?: \((\w{3}))?/.exec(name) ?? [], change = usable(String(value).replace(/[−–]/, '-').replace('%', ''), -50, 50);
  const [, way, stated] = / (in|de)creased at an annual rate of (\d+(?:\.\d+)?) percent/.exec(text) ?? [];
  const [, titled, of, estimate] = /^([1-4])\w\w Quarter(?: and Year)? (\d{4})(?:, (\w+) estimate)?$/.exec(period) ?? [];
  const labelled = GDP_LABELS[label?.toLowerCase()], [, told = estimate] = / according to the (\w+) estimate\b/.exec(text) ?? [];
  if (!quarter) throw new Error('its quarter could not be read');
  if (titled !== quarter || of !== year) throw new Error('its page is about two different quarters');
  if (labelled ? labelled !== estimate : !stated || told !== estimate) throw new Error('its page does not show the figure of this estimate');
  if (stated && Number(stated) * (way === 'de' ? -1 : 1) !== change) throw new Error('its page gives two different figures');
  return { at: year + '-Q' + quarter, value: change, ...(estimate ? { estimate } : {}), ...(link ? { page: link } : {}) };
}

// The labour department's data service, one series a request, as { '2026-11': 336.04 }. A month without a survey reads
// "-", and M13 is the average of a year.
const LABOR_URL = 'https://api.bls.gov/publicAPI/v1/timeseries/data/';
function laborMonths(answer) {
  const { status, Results } = JSON.parse(answer);
  if (status !== 'REQUEST_SUCCEEDED') throw new Error('the data service answered ' + status);
  const months = (Results?.series?.[0]?.data ?? []).map(({ year, period, value }) => [year + period.replace('M', '-'), decimal(value)]);
  const read = Object.fromEntries(months.filter(([at, value]) => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(at) && value > 0));
  return { read, newestFirst: Object.keys(read).sort((a, b) => b.localeCompare(a)) };
}
function unemploymentRate(answer) {
  const { read, newestFirst: [at] } = laborMonths(answer);
  return { at, value: usable(read[at], 0.1, 60) };
}
// The change over twelve months to one decimal, from the index before seasonal adjustment, as the department states it.
// A month whose same month a year earlier has no index is passed over: there was none for October 2025. `latest` then
// names the newer month, whose release is out all the same.
function consumerPrices(answer) {
  const { read, newestFirst } = laborMonths(answer), yearBefore = at => (Number(at.slice(0, 4)) - 1) + at.slice(4), [latest] = newestFirst;
  const at = newestFirst.find(month => read[yearBefore(month)]);
  if (!at) throw new Error('no month with the same month a year earlier');
  return { at, value: usable(((read[at] / read[yearBefore(at)] - 1) * 100).toFixed(1), -20, 50), ...(latest === at ? {} : { latest }) };
}
