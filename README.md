# MoatPillar

**The facts, dated and sourced. The judgment is yours.**

MoatPillar is an open-source daily brief for value investors, covering the US and China, built with n8n. Each brief holds figures from official publishers that let everyone reuse them, each with its day or period and its source, and selected official releases found since the brief before. A few figures are our own calculation from theirs, such as the yuan per dollar: [CREDITS.md](CREDITS.md) names them. Where a publisher doesn't allow its figures to be shown, the brief links to a free page instead. It ends with questions to think about, never with a verdict. The briefs go to a Telegram channel and a static dashboard, free of charge.

The AI's daily call is paused, and nothing is graded: it was judged by index prices that we may not show. Its record so far stays on the dashboard. The long-term reading on fixed rules is paused too, because the valuation figures it needs may not be shown.

MoatPillar was called MarketPulse until its beta in October 2026. It is an independent open-source project, not affiliated with OANDA's MarketPulse or with n8n. The repository was renamed from MarketPulse at the same time; some folder names, such as `MarketPulse-Secure/`, keep the old name.

[Dashboard](https://creator35lwb-web.github.io/MoatPillar/) · [Telegram channel](https://t.me/MoatPillar) · [Issues](https://github.com/creator35lwb-web/MoatPillar/issues) · [MIT license](LICENSE)

## Repository status

This checkout contains the schema-v3 implementation and a reproducible **46-node** workflow export. Deploying this code and importing the workflow are separate operator steps. Check execution records, publication timestamps, and deployed versions before assuming the hosted system matches this code.

The original dashboard snapshots dated August 9, 2026 (US) and August 10, 2026 (CN) are **historical, unverified legacy data**. A frozen allowlist permits their unchanged presence during migration; their presence does not establish current service health or approval under the new contract.

## What the checks establish

Every figure is read from its publisher, or calculated from the publisher's figures, with the day, month, quarter or year it is about. The end of a brief says which publisher supplied it, with a link to the page of its release or month where the brief knows it, and otherwise to the publisher's page on that figure. A figure that is missing, old or out of range is named at the top of the brief and never replaced by another one. When most figures are missing, the post says so and the dashboard keeps the last brief.

Every figure has one definition: its name, its unit, the kind of period it is about, how old it may be, and which numbers it can have. It is applied before the post is sent. Before a brief's file can reach the dashboard, a gate in this repository writes the words again from the numbers in the file, and refuses the file if a label, a unit, a period, a credit or a link is another one. The tests run both briefs and the Weekly from start to finish on made-up answers.

These checks establish **where a figure comes from and which day it is about**. They don't prove that a publisher's figure is right, and publishers revise theirs. Sources can be delayed, incomplete, or wrong.

The steps that write and check AI commentary are still in the workflow, switched off. [Architecture](docs/ARCHITECTURE.md#commentary-switched-off) describes what they check.

## Coverage and schedules

| Edition | Figures | Official releases |
|---|---|---|
| US | Treasury yields, the Federal Reserve's target range and dollar index, the Financial Stress Index, gold and oil as monthly averages, GDP, consumer prices, unemployment | Federal Reserve, BEA, Census Bureau, BLS |
| China | The 10-year government bond yield, yuan per US dollar, gold as a monthly average, consumer and producer prices, the manufacturing PMI, and GDP and unemployment by the year | National Bureau of Statistics |

No figure needs an API key or a paid licence. [CREDITS.md](CREDITS.md) names every publisher, its terms, and the day we read them. Share indices, valuations and company prices are not in the briefs, because we found no free source that allows it. The briefs link to free pages where readers can look them up.

The weekly job that builds the calendar of release dates asks FRED to confirm some of them. This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.

The workflow template uses `Asia/Kuala_Lumpur` (UTC+8):

| Trigger | MYT | UTC |
|---|---|---|
| US digest | Daily at 21:00 | Daily at 13:00 |
| China digest | Monday–Friday at 16:30 | Monday–Friday at 08:30 |
| Weekly summary | Sunday at 08:00 | Sunday at 00:00 |

These are execution schedules, not promises that every source has a new figure. Publication monitoring allows one hour of grace. The weekly summary reads our own published files and the stored record: which official releases our briefs listed for the first time that week, what they could not check, and what is scheduled next. It fetches no market data and calls no model.

The commentary steps, switched off, select Google Gemini `gemini-3.8-flash` with Groq `openai/gpt-oss-120b` as the fallback.

## Build and check locally

Use Node.js 22 from the repository root. These checks use built-in Node modules and offline fixtures:

```sh
node scripts/build-workflow.mjs
node --test tests/*.mjs
node scripts/build-workflow.mjs --check
node .github/scripts/validate-dashboard-data.mjs --allow-historical
node .github/scripts/check-freshness.mjs
```

The builder creates `MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json` and its hash manifest. The freshness command shown above observes local files without changing issues or sending messages.

The validator checks both required dashboard files. It accepts the current schema v3 and the schema v2 before it, each by its own rules; `--allow-historical` additionally permits only the exact hash-pinned original legacy snapshots. It does not approve arbitrary old-format data.

## Run your own instance

1. Prepare an n8n installation and an owner account. The Docker files under [MarketPulse-Secure](MarketPulse-Secure/) are deployment templates that require configuration and runtime verification.
2. Import the generated [CURRENT workflow](MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json) while inactive.
3. Follow the [workflow setup guide](MarketPulse-Secure/workflows/README.md) to bind credentials and replace destination placeholders. Read the terms in [CREDITS.md](CREDITS.md) for your own use: some publishers set conditions.
4. Test against your own Telegram destination and repository, then verify publication independently from message delivery.
5. Set GitHub Pages to **GitHub Actions** so deployment uses the validated artifact, and activate schedules after checking your installation.

Importing a workflow does not configure credentials, deploy Pages, or prove delivery. Changing source files does not update a running n8n workflow automatically.

## Project layout

| Path | Purpose |
|---|---|
| `src/n8n/` | Edition wrappers, shared Code-node runtimes, and verification policy |
| `scripts/workflow-template.json` | Sanitized workflow graph, settings, and node configuration |
| `scripts/node-sources.json` | Workflow-node mapping and ordered shared-source includes |
| `scripts/node-source.mjs` | Source resolver used by the builder and offline node tests |
| `scripts/analysis-contract.txt` | Shared constraints appended to all four analyst prompts |
| `scripts/analysis-contract-backup.txt` | Extra style points appended to the two backup analyst prompts |
| `scripts/build-workflow.mjs` | Reproducible export and source-hash manifest |
| `scripts/build-calendar.mjs` | The calendar of official release dates, for a weekly job |
| `scripts/build-monthly-prices.mjs` | The World Bank's monthly prices of gold and oil, for a weekly job |
| `docs/` | Static dashboard, data, and architecture documentation |
| `.github/` | Publication validator, Pages workflow, and freshness monitor |
| `tests/` | Offline boundary, producer, source, dashboard, and monitor checks |
| `MarketPulse-Secure/workflows/archive/` | Historical exports; not the current import target |

The displayed track record is a retrospective comparison of the AI's stored daily calls with later benchmark movement. It is not a trading return, a forecast guarantee, or a measure of all commentary accuracy. It is paused with the daily call: it stands as it was, and a day without a call counts as neither right nor wrong. From the beta onward, it counts only calls made and graded under the same rules. The record published before the beta is archived unchanged in [`docs/archive/pre-beta.html`](https://creator35lwb-web.github.io/MoatPillar/archive/pre-beta.html); `scripts/archive-pre-beta.mjs` copies it exactly from the repository history.

Read [Architecture](docs/ARCHITECTURE.md) for the publication contract and [Contributing](CONTRIBUTING.md) for development guidance. MoatPillar is informational software, not financial advice.

## Contributing and credits

Contributions are welcome, from code and design to a report of a number that looks wrong. Start with [Contributing](CONTRIBUTING.md).

MoatPillar is created and maintained by Alton ([@creator35lwb-web](https://github.com/creator35lwb-web)), working with AI coding agents. Everyone whose pull request is merged is credited here and appears in GitHub's [contributors list](https://github.com/creator35lwb-web/MoatPillar/graphs/contributors). The data, software and ideas MoatPillar builds on are acknowledged in [CREDITS.md](CREDITS.md).
