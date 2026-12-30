# MarketPulse architecture

This document describes the schema-v3 repository implementation (W80). Deploying this code and importing the workflow are separate operator steps. Inspect actual deployed versions and publication timestamps; a source checkout or successful local test does not establish a live deployment.

## Workflow and source ownership

The generated export contains 46 nodes spanning the US and China briefs, error/status notifications, and a weekly summary. Eight of them are switched off: the steps that combine the figures for the AI, ask it, and verify its answer, for each edition. n8n passes over a step that is switched off and hands its input on. The workflow timezone is `Asia/Kuala_Lumpur`; US runs daily at 21:00 MYT, China runs weekdays at 16:30 MYT, and the weekly summary runs Sunday at 08:00 MYT.

The graph and node configuration live in [workflow-template.json](../scripts/workflow-template.json). [node-sources.json](../scripts/node-sources.json) maps Code nodes to editable files under [src/n8n](../src/n8n/) and declares ordered shared-source includes. [node-source.mjs](../scripts/node-source.mjs) resolves those bodies for both the builder and offline node tests. Shared runtimes hold rendering, combining and verification behavior; shared fetching helpers handle common provider operations. Edition wrappers supply edition-specific configuration.

The builder embeds the shared policy in each verifier, appends [analysis-contract.txt](../scripts/analysis-contract.txt) to the four analyst prompts and [analysis-contract-backup.txt](../scripts/analysis-contract-backup.txt) to the two backup ones, checks node syntax without execution, and writes the export and manifest. The manifest hashes every included source file.

Edit those sources and rebuild. Editing only the generated JSON creates drift that `--check` rejects. Public exports are inactive and contain credential/destination placeholders, without runtime ledger state.

## Daily data flow

```mermaid
flowchart TD
    S[Edition schedule] --> F[Fetch figures and official releases]
    F --> T[Compose the Telegram post]
    F --> D[Prepare the dashboard's file]
    L[(Stored record)] --> T
    L --> D
    T --> TG[Telegram delivery]
    D --> G[Commit edition JSON to repository]
    G --> Q[Tests, export check, and payload validation]
    Q --> P[Upload and deploy the validated Pages artifact]
    G --> W[Repository freshness monitor]
```

`fetch-market-helpers.js` and the readers of each edition ask the publishers and turn every answer into a figure with its day, month, quarter or year. An answer that is missing, old, out of range or contradicts itself gives no figure, and the brief names it as missing. `brief-sections.js` turns figures into sections, once for both outputs. `compose-telegram-runtime.js` prints them as a post, and `prepare-dashboard-runtime.js` as the page's file. Of everything a run carries they read three fields only: `figures`, `officialReleases` and `_health`.

The two delivery branches have separate outcomes. A Telegram success does not establish GitHub publication or Pages deployment. Recover a failed publisher using its saved output where possible, instead of repeating an already-delivered digest.

Channel failures are not fully isolated: under the configured n8n execution order, Telegram runs first. If its retries are exhausted, the node's stop-on-error behavior can prevent the dashboard branch from running. Producer unit tests do not establish channel failure isolation.

## Which figures a brief may show

A figure needs three things: a publisher whose terms let everyone reuse it, the day or period it is about, and the credit its publisher asks for. [CREDITS.md](../CREDITS.md) lists the publishers and their terms.

The rule is held in two places. The fetch code asks no other address. And [validate-brief.mjs](../.github/scripts/validate-brief.mjs), which runs before every deployment, holds the lists: the figures of each edition by section and label, whose credit each one needs, whose releases may be listed, and the pages a brief may link to. A new figure has to be added there on purpose, with its credit.

For what may not be shown, the brief links to a free page and asks a question. No label, score or comparison may rest on such a figure either.

The monthly prices of gold and oil come from a file of ours, `docs/data/monthly-prices.json`. A weekly job copies them from the World Bank's spreadsheet (`scripts/build-monthly-prices.mjs`), and refuses it at the first surprise.

## Commentary, switched off

The AI's daily call was graded against index closes that may not be shown. Until there is a yardstick that may be used, its steps are switched off, no call is made and nothing is graded. The stored record is read and never written. The code and its tests stay in the repository; what they check is this.

The model response must be one JSON object with exactly:

```text
sentiment, confidence, claims, interpretation, wisdom
claims[]: claim, basedOn, direction
```

Sentiment is one of `Bullish`, `Cautiously Bullish`, `Neutral`, `Cautiously Bearish`, or `Bearish`. Confidence is `High`, `Medium`, or `Low`. Direction is `supports_bullish`, `supports_bearish`, or `neutral`.

The policy accepts one to six claims. It rejects missing fields, extra fields, malformed citations, unavailable evidence, unsupported enum values, excessive text, and numeric prose recognized by its conservative Unicode/English filter. Numeric fact strings must match the supported complete-value grammar; finding a numeric substring is insufficient. Any failure withholds the whole commentary, and a raw response is never forwarded.

This is a **schema and attribution check**, not semantic fact checking. A claim can cite an available value while drawing an unsupported conclusion.

Approved commentary then passes two editorial rules. `analysis-policy.js` removes sentences that advise a named audience ("investors should"), and `reader-instructions.js` removes sentences that command the reader ("Buy…", "When markets are fearful, look for…"). Both leave the sentence out of the paragraph or the optional closing line; in a claim, either one withholds the commentary, because a claim cannot be edited away from its evidence. `reader-instructions.js` also leaves out a closing line that names one of a short list of well-known investors ("Buffett advises…"), because no source is held for such sayings; a name that is not on the list still passes. Text is never reworded. These are word rules: an instruction phrased in a way they don't list can still pass.

The rules for dated index closes (`market-sessions.js`) and for the long-term reading (`long-term-reading.js`) rest for the same reason.

## Selected official releases

Since W77 each brief lists what the Federal Reserve, BLS, BEA and the Census Bureau, or China's National Bureau of Statistics, published since the brief before. The list covers main statistics and Federal Reserve decisions, not company or policy news.

- **Wording.** US releases are quoted from the publisher's feed, those of the BEA from its page for the statistic. For China a fixed English sentence carries the figure. A change is called one from a year earlier only where the bureau says so, of that statistic and that period, in the title or in the release itself. If the two disagree there is no figure. Without a usable figure the release is named, with its link.
- **Evidence.** A figure is quoted only with a link to the publisher's own website. A release that came without one is named, and the line says why its figures are left out.
- **Dates.** Each line carries its publisher and its day. One that should have been in an earlier brief is marked as missed. A Chinese title without a year is about the period that had just ended, so "December" in January is the year before's. A period that is not over is never taken over. A release without a readable date or period is named below the list.
- **BEA.** Its feed lies on a server that is closed to programs, and keeps only a part of its releases. So its two open pages, for GDP and for personal income, are read and judged one by one. A release counts when the page's title, words and day agree, and once its hour has passed for certain: by the release's own page, by our calendar's entry for that day, or when the day is over in New York. Until then it is held, and tried again in the next brief. A page is behind when a newer release was due since, by the day it names itself or by our calendar. A planned hour never proves a release; it only shows a gap.
- **BLS.** Its data service gives the figures without a day, so consumer prices and unemployment are judged one by one by the department's schedule in our calendar. A month that the service shows before its planned hour is held, and a month that was due and is not there yet is named. The plan of a day on which the service still had nothing is never given as the day of a release.
- **Outcome.** `delivered` lists something. `quiet` means every publisher was read and settled, and had nothing new. `partial` means nothing was found, and something is left open. `failed` means nobody could be read, and stands apart from the notice about missing readings.
- **Gaps.** `checked` names who was read and settled, `gaps` who was not, down to the statistic for the BEA and the BLS. The lines under the list give the reason: not read, held, due and not found yet, or a page that does not say when the next release is due. They stand there also when other releases are listed. `pending` says the same of the brief's own figures that wait for a release, and the record keeps the gaps of the last ten days for the Weekly.
- **Record.** Each published brief carries what the last 150 days of briefs listed, by statistic and period, and the next brief reads it from the repository, or from the website. So each release is listed once, also when its publisher gives it a new date, and one that was missed still follows. A publisher's later correction under the same period is not announced. When the record is out of reach or damaged the brief says that a release may be missing or repeated. A release that such a gap may hide says that it may repeat an earlier post.

## Dashboard contract

Each new edition file uses `schemaVersion: 3` and is stored at `docs/data/latest-us.json` or `docs/data/latest-cn.json`.

| Field | Contract |
|---|---|
| `edition`, `generatedAt`, `dateLabel` | Expected edition and real ISO UTC generation timestamp |
| `phase` | `beta`, for the tag beside the project's name. It does not depend on the record |
| `health` | `OK`, or `DEGRADED` with the names of the figures that are missing |
| `sections` | In fixed order: rates, stress (US only), markets, economy, pages to look things up, the record. Each row has its label, value and day, month, quarter or year |
| `officialReleases` | The outcome (`delivered`, `quiet`, `partial`, `failed`), who was read and settled (`checked`) and who was not (`gaps`), which of the brief's figures wait for their release (`pending`), the lines under the list, each release with its period, publisher, day, text and link, and the record the next brief reads |
| `trackRecord`, `history` | The record of the AI's daily calls as it stood when they were paused, with each call and its result, and without any market change |
| `credits` | Every publisher that supplied something, with its site, and its licence, day of access or sentence where it asks for one |

No other field is accepted, at any depth.

Prepare skips the dashboard for an outage, or when no figure could be read; the last published brief stays. A run with some figures missing is published, and names them.

Files of the format before it (`schemaVersion: 2`) stay valid under their own rules, and the page still shows them: the last brief before the change, and any published after a rollback. For the same reason `docs/data/shiller-e10.json` is still here. No step of this workflow reads it, and no job refreshes it.

## Historical data and publication

The original US August 9 and China August 10, 2026 snapshots predate schema v2. A frozen raw-byte hash allowlist lets those exact files remain visible as historical, unverified data while repairs are prepared. It does not assign an approval verdict to their old commentary, and any changed legacy payload loses the exception.

The Dashboard Contract and Pages workflow runs regression tests, verifies the generated workflow export, validates both dashboard files, and uploads the `docs` artifact from that same job. The deployment job depends on successful validation and uses that artifact. Repository Pages settings must use GitHub Actions; branch-based Pages publication would bypass this workflow's dependency.

A failed validation prevents a new Pages deployment. It does not undo a Git commit or a Telegram message. A successful validation also does not prove that source data is fresh or correct.

## Freshness and recovery

The monitor checks repository payloads against the publication contract and their timestamps. The latest elapsed deadlines are 14:00 UTC daily for US and 09:30 UTC on weekdays for China, including one hour of grace after the configured runs. Checks occur hourly and after edition-file pushes to `main`.

Alerts describe missing dashboard repository updates. They do not infer that the host is offline, that Telegram failed, or that the served website refreshed. Existing legacy alert titles remain recognizable.

An edition has at most one open alert: one per outage. It opens at the first missed deadline, each later deadline that passes without an update is added to it, and it closes when a current edition is published. The original issue body, every missed date and the recovery timestamp remain recorded together; a later publication does not fill in a missed date. Repeated checks do not duplicate an open alert, and an alert closed by an operator stays acknowledged for the dates it lists. The monitor tracks observed expected dates, rather than reconstructing every historical gap after a monitor outage.

The public channel gets two plain-language notices per outage: one when it starts and one when it ends. They describe only what the monitor can see, the dashboard's data, and say that a brief missing from the channel too was missed and is not filled in later.

## Ledger limits

While the daily call is paused, nothing below writes to the record. The verifier records approved daily observations only with a finite positive benchmark session timestamp. Unknown-session runs cannot replace the latest timestamped prior. History is bounded, with same-day replacement and market-session guards.

The existing scorer compares a prior sentiment with a later benchmark change, using market-time, date-gap, and duplicate guards. Small directional moves can be marked flat and excluded from its decided-outcome ratio. These are retrospective labels, not portfolio performance. Older records retain their original scoring semantics.

## Local verification

Run from the repository root with Node.js 22:

```sh
node scripts/build-workflow.mjs
node --test tests/*.mjs
node scripts/build-workflow.mjs --check
node .github/scripts/validate-dashboard-data.mjs --allow-historical
node .github/scripts/check-freshness.mjs
```

The tests use local fixtures and mocked dependencies. The final command is observation-only. These checks do not test provider credentials, n8n database migrations, real Telegram delivery, or production deployment. See the [workflow setup guide](../MarketPulse-Secure/workflows/README.md) for installation steps.
