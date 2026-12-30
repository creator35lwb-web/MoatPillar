// The US brief's figures and official releases (W80). Every source lets everyone reuse its figures, and none asks for a
// key. The notices were read on 30 December 2026: CREDITS.md.
const { figures, text, fail, hasTime, figure, finish, published } = marketFetch(options => this.helpers.httpRequest(options));
const now = Date.now();

await figure('yields', 'Treasury yields', () => treasuryYields(text, now));
await figure('fedRange', 'Fed target range', async () => fedTargetRange(await text(FED_RANGE_URL)));
await figure('stress', 'financial stress', async () => stressIndex(await text(STRESS_URL), now));
await figure('dollar', 'dollar index', async () => fedDollarIndex(await text(DOLLAR_URL), now));
await figure('gold', 'gold', async () => monthlyAverage(await published(PRICES_FILE, 'Monthly prices'), 'gold', now));
await figure('oil', 'oil', async () => monthlyAverage(await published(PRICES_FILE, 'Monthly prices'), 'oil', now));
await figure('gdp', 'GDP', async () => growthOf(MP_RELEASES.beaPage(await text(MP_RELEASES.BEA_PAGES.GDP))));
await figure('cpi', 'consumer prices', async () => consumerPrices(await text(LABOR_URL + 'CUUR0000SA0')));
await figure('unemployment', 'unemployment', async () => unemploymentRate(await text(LABOR_URL + 'LNS14000000')));

return finish(await MP_RELEASES.gather('US', { text, published, fail, hasTime, now, figures }).catch(e => fail('Official releases', e)));
