// The China brief's figures and official releases (W80). Every source lets everyone reuse its figures, and none asks for
// a key. The notices were read on 29 and 30 December 2026: CREDITS.md.
const { figures, text, fail, hasTime, figure, finish, published } = marketFetch(options => this.helpers.httpRequest(options));
const now = Date.now();

await figure('bond', 'government bond yield', () => bondYield(text, now));
await figure('yuan', 'yuan', async () => yuanRate(await text(ECB_RATES_URL), now));
await figure('gold', 'gold', async () => monthlyAverage(await published(PRICES_FILE, 'Monthly prices'), 'gold', now));
const { nbs, listing } = await readNbsList({ text, fail, hasTime, now });
await figure('cpi', 'consumer prices', () => nbsChange('cpi', nbs.cpi, text));
await figure('ppi', 'producer prices', () => nbsChange('ppi', nbs.ppi, text));
await figure('pmi', 'manufacturing PMI', () => nbsSurvey(nbs.pmi, text));
await figure('gdp', 'GDP', async () => yearlyFigure(await text(WORLD_BANK_URL + 'NY.GDP.MKTP.KD.ZG' + WORLD_BANK_ROWS)));
await figure('unemployment', 'unemployment', async () => yearlyFigure(await text(WORLD_BANK_URL + 'SL.UEM.TOTL.ZS' + WORLD_BANK_ROWS)));

return finish(await MP_RELEASES.gather('CN', { text, published, fail, hasTime, now, figures, listing }).catch(e => fail('Official releases', e)));
