// The list of releases as the file holds it: known fields only.
function listedReleases(list) {
  if (!list) return {status: 'failed', checked: [], gaps: [], pending: {}, notes: ['None listed: this brief kept no record of the step.'], items: [], memory: null};
  const {status, checked, gaps = [], pending = {}, notes, items, memory} = list;
  return {status, checked, gaps, pending, notes, memory: memory && {days: {}, ...memory}, items: items.map(({name, period, publisher, from, published, text, url}) =>
    ({name, period, publisher, from, published, text, url: MP_BRIEF.httpUrl(url)}))};
}

// The dashboard's file of a brief (W80), schema 3: the same sections as the post, the releases with the record of them
// that the next brief reads, and the credits.
function MP_PREPARE(EDITION, {$input, $getWorkflowStaticData, Date: RuntimeDate, console}) {
  const now = new RuntimeDate(), {figures, releases, health} = MP_BRIEF.readRun($input.all());
  const read = Object.keys(figures).length;
  if (!read || !['OK', 'DEGRADED'].includes(health.status)) {
    console.error('[MarketPulse][PUBLISH-GUARD] dashboard publish SKIPPED (figures=' + read + ', health=' + health.status + ') - the last published brief stays.');
    return [];
  }
  const dateLabel = now.toLocaleDateString('en-US', {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'});
  const {grades, calls} = MP_BRIEF.stored(EDITION, $getWorkflowStaticData), resultOf = new Map(grades.map(({priorDate, result}) => [priorDate, result]));
  const payload = {
    schemaVersion: 3,
    edition: EDITION,
    generatedAt: now.toISOString(),
    dateLabel,
    phase: MP_PHASE.CURRENT,
    health,
    sections: MP_BRIEF.sections(EDITION, {figures, grades, now}),
    officialReleases: listedReleases(releases),
    // The record as it stood when the AI's daily call was paused, and the calls behind it. No market change is shown.
    trackRecord: {status: 'paused', since: grades[0]?.priorDate ?? '', upTo: grades.at(-1)?.scoredDate ?? ''},
    history: calls.map(({date, sentiment}) => ({date, sentiment: sentiment || 'n/a', result: resultOf.get(date) ?? null})),
    credits: MP_SOURCES.credited(EDITION, {figures, releases, now}),
  };
  return [{json: {dashboardJson: JSON.stringify(payload, null, 2), commitMessage: 'Publish ' + EDITION + ' dashboard data - ' + dateLabel}}];
}
