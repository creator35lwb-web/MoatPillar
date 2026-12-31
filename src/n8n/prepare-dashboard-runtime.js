// The list of releases as the file holds it: known fields only. A list without its newest ones has nothing in them. The
// record of it gets the period of each figure that this brief shows, so that no later one goes back behind it (W90).
function listedReleases(list, figures) {
  if (!list) return {status: 'failed', checked: [], gaps: [], pending: {}, notes: ['None listed: this brief kept no record of the step.'], items: [], memory: null};
  const {status, checked, gaps = [], pending = {}, notes, items, memory} = list, shown = Object.fromEntries(Object.entries(figures).map(([key, {at}]) => [key, at]));
  return {status, checked, gaps, pending, notes, memory: memory && {days: {}, plans: {}, ...memory, newest: {...memory.newest, ...shown}}, items: items.map(({name, period, publisher, from, published, text, url}) =>
    ({name, period, publisher, from, published, text, url: MP_BRIEF.httpUrl(url)}))};
}

// The dashboard's file of a brief (W80), schema 3: the figures themselves, the same sections as the post, the releases
// with the record of them that the next brief reads, and the credits. The gate writes the sections and the credits again
// from the figures, and lets no other through (W89).
function MP_PREPARE(EDITION, {$input, $getWorkflowStaticData, Date: RuntimeDate, console}) {
  const now = new RuntimeDate(), {figures, releases, health} = MP_BRIEF.readRun(EDITION, $input.all(), now);
  if (health.status === 'OUTAGE') {
    console.error('[MarketPulse][PUBLISH-GUARD] dashboard publish SKIPPED (figures=' + Object.keys(figures).length + ', health=OUTAGE) - the last published brief stays.');
    return [];
  }
  const dateLabel = MP_BRIEF.dateLabel(now), {grades, calls} = MP_BRIEF.stored(EDITION, $getWorkflowStaticData), resultOf = new Map(grades.map(({priorDate, result}) => [priorDate, result]));
  // The record as it stood when the AI's daily call was paused, and the calls behind it. No market change is shown.
  const trackRecord = MP_BRIEF.summary(grades);
  const payload = {
    schemaVersion: 3,
    edition: EDITION,
    generatedAt: now.toISOString(),
    dateLabel,
    phase: MP_PHASE.CURRENT,
    health,
    figures,
    sections: MP_BRIEF.sections(EDITION, {figures, calls: trackRecord, now}),
    officialReleases: listedReleases(releases, figures),
    trackRecord,
    history: calls.map(({date, sentiment}) => ({date, sentiment: sentiment || 'n/a', result: resultOf.get(date) ?? null})),
    credits: MP_SOURCES.credited(EDITION, {figures, releases, now}),
  };
  return [{json: {dashboardJson: JSON.stringify(payload, null, 2), commitMessage: 'Publish ' + EDITION + ' dashboard data - ' + dateLabel}}];
}
