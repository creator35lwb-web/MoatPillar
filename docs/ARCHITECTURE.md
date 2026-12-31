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
    L[(Stored record)] --> D
    T --> TG[Telegram delivery]
    D --> G[Commit edition JSON to repository]
    G --> Q[Tests, export check, and payload validation]
    Q --> P[Upload and deploy the validated Pages artifact]
    G --> W[Repository freshness monitor]
```

`fetch-market-helpers.js` and the readers of each edition ask the publishers and turn every answer into a figure with its day, month, quarter or year. An answer that is missing, old, out of range or contradicts itself gives no figure, and the brief names it as missing. `brief-sections.js` checks each figure once more against its definition and turns figures into sections, with the same code for both outputs. `compose-telegram-runtime.js` prints them as a post, and `prepare-dashboard-runtime.js` as the page's file. Only the file has the record of the AI's past calls. The page shows it as paused, the daily posts leave it out, and the Weekly tells it only for a week that still has a call. Of everything a run carries they read three fields only: `figures`, `officialReleases` and `_health`.

The two delivery branches have separate outcomes. A Telegram success does not establish GitHub publication or Pages deployment. Recover a failed publisher using its saved output where possible, instead of repeating an already-delivered digest.

Channel failures are not fully isolated: under the configured n8n execution order, Telegram runs first. If its retries are exhausted, the node's stop-on-error behavior can prevent the dashboard branch from running. Producer unit tests do not establish channel failure isolation.

## Which figures a brief may show

A figure needs three things: a publisher whose terms let everyone reuse it, the day or period it is about, and the credit its publisher asks for. [CREDITS.md](../CREDITS.md) lists the publishers and their terms.

The rule is held in three places. The fetch code asks no other address. [brief-sections.js](../src/n8n/brief-sections.js) has one definition for each figure: its name, the kind of period it is about, how old it may be, the numbers it can have, and its row with label, unit and period. A figure without a definition is not there for a brief, and one that does not fit its own is left out and named as missing, before the post is sent. And [validate-brief.mjs](../.github/scripts/validate-brief.mjs), which runs before every deployment, compares the file with what the same code makes of the file's own numbers. [source-credits.js](../src/n8n/source-credits.js) says whom a brief credits, for which figure, and in which words.

GDP, consumer prices and unemployment of the US wait for their release. While a release was not read, is held until its hour has passed, or was due and is not found, its figure is not shown and is named as missing. So it is when the list of releases is not there, has failed, or names the publisher among its gaps. China's consumer prices, producer prices and PMI are read from the bureau's list itself. They wait where our calendar says that a newer release was due and the list does not have it. So the economy and the list of releases never tell two stories. After a government shutdown or a new schedule such a figure can be missing for days or weeks, until the publisher's page or our calendar has caught up.

No figure goes back. Each file keeps on record the newest period that a brief has shown of every figure. An answer about an earlier period is an old page: that figure is left out and named as missing until the publisher shows the later period again. So is GDP by an earlier estimate of the same quarter, once a brief has had a later one, and the Federal Reserve's target range from before a decision to move it. If a publisher takes a period back for good, the figure stays away until a later period is out, or until its entry in the last published file is removed by hand. It stands under `officialReleases.memory.newest`, and for a release of the BEA also under `officialReleases.memory.shown`.

For what may not be shown, the brief links to a free page and asks a question. No label, score or comparison may rest on such a figure either.

The monthly prices of gold and oil come from a file of ours, `docs/data/monthly-prices.json`. A weekly job copies them from the World Bank's spreadsheet (`scripts/build-monthly-prices.mjs`), and refuses it at the first surprise.

### Changing what a brief says

The gate accepts only the words that the code on `main` writes. The running workflow gets new code by hand, later than `main`. Between the two, every file it publishes has the former words. So a change of a label, a unit, a sentence or a credit takes these steps:

1. The pull request changes `brief-sections.js` or `source-credits.js`, copies both files as they were before into `.github/scripts/former/`, and adds the copies to `WRITERS` in `validate-brief.mjs`. Without the copies its own checks fail, because they read the files published last.
2. After the merge the workflow is changed. The gate accepts a file that is written wholly by one of the two, and no mixture.
3. Once both editions have published with the new words, a second pull request removes the copies.

A rollback of the workflow before the third step needs nothing else.

## Commentary, switched off

The AI's daily call was graded against index closes that may not be shown. So the call is paused: its steps are switched off, no call is made and nothing is graded. The stored record is read and never written. The code and its tests stay in the repository; what they check is this.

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

Since W77 each brief lists what the Federal Reserve, BLS, BEA and the Census Bureau, or China's National Bureau of Statistics, published since the brief before. The list covers main statistics, and the decisions and meeting minutes of the Federal Reserve. It covers no company news and no other policy news.

- **Wording.** US releases are quoted from the publisher's feed, those of the BEA from its page for the statistic, and a policy decision from the Federal Reserve's statement of that day. The words count only where they begin as the publisher begins them on that statistic, for the whole country, and where they name the period of the release before any other. Where the BEA's name an estimate, or its page shows a rate beside them, those have to agree as well. For China a fixed English sentence carries the figure. One that only the release's own page gives, such as the PMI, counts only where the month of the title stands with it. A change is called one from a year earlier only where the bureau says so, of that statistic and that period, in the title or in the release itself. If the two disagree there is no figure. Without usable words the release is named, with its period, day and link.
- **Evidence.** A figure is quoted only with a link to the publisher's own website. A release that came without one is named, and the line says why its figures are left out.
- **Dates.** Each line carries its publisher and its day, and for the BLS the planned day, named as such. One that should have been in an earlier brief is marked as missed, but not where only the planned day is known: nobody says whether that day was kept. A Chinese title without a year is about the period that had just ended, so "December" in January is the year before's. A period that is not over is never taken over. A release without a readable date or period is named below the list.
- **BEA.** Its feed lies in a folder that its server closes to programs, and holds only a part of its releases. So its two open pages, for GDP and for personal income, are read and judged one by one. A release counts when the page names the statistic, its period and its day, and once its hour has passed for certain: by the release's own page, which has to repeat title and day, by our calendar's entry for that day, or when the day is over in New York. Until then it is held, and tried again in the next brief. Only its own page gives an hour that the list may state: by a plan alone, the release stands under its day. A page is behind when a newer release was due since, by the day it names itself or by our calendar. A page that shows an earlier release than the record has is an old copy. The rate of GDP counts only as the figure of the same estimate as the release beside it: by its own label on the page, or, where that is none we know, by the release's words with the same rate. A planned hour never proves a release; it only shows a gap.
- **BLS.** Its data service gives the figures and does not say when they came out. So a new month is a release, and consumer prices and unemployment are judged one by one by the department's schedule. A month that the service shows before its planned hour is held, and one that was due and is not there yet is named. The schedule comes from our calendar. The record keeps it as well, for the days on which the calendar cannot be read, and because the calendar drops a plan a week after its day. The list says for which day a release was planned ("BLS, scheduled for Jan 8"), and never on which day it came out. A month without a plan is named in each brief, as a release without a date, until there is one. Its figure is shown all the same, because the service names its month.
- **China's bureau.** Its list gives the day of each release. Our calendar has the days that the bureau plans for consumer prices, producer prices and the PMI. One that was due, and that neither the list nor the record has, nor a later one, is named, and the older figure is left out: the release is late, or the list has fallen behind. Of 2026, 29 of these releases were checked, and each came out on its planned day. The record keeps the plans, as it does for the BLS.
- **Outcome.** `delivered` lists something. `quiet` means every publisher was read and settled, and had nothing new. `partial` means nothing was found, and something is left open. `failed` means nobody could be read, and stands apart from the notice about missing readings.
- **Gaps.** `checked` names who was read and settled, `gaps` who was not, down to the statistic for the BEA, the BLS and China's bureau. The lines under the list give the reason: not read, older than what an earlier brief had, held, due and not found yet, with a line for each planned day, or a page that does not say when the next release is due. They stand there also when other releases are listed. `pending` names the brief's own figures that are left out for one of these reasons, and the record keeps for the last ten days what each brief left open, for the Weekly.
- **Record.** Each published brief carries what the last 150 days of briefs listed, by statistic and period, and the next brief reads it from the repository, or from the website. So each release is listed once, also when its publisher gives it a new date, and one that was missed still follows. A publisher's later correction under the same period is not announced. When the record is out of reach or damaged the brief says that a release may be missing or repeated. A release that such a gap may hide says that it may repeat an earlier post. An entry whose time cannot be read still counts as listed. It is written again as listed `before` the brief whose file was damaged, and no time is made up for it.
- **Limits.** Each page of the BEA shows only its newest release. Of two estimates that come out between two briefs, the earlier one is not listed. The lists of the Federal Reserve and the Census Bureau do not say what is due, so a brief cannot tell that one of them has fallen behind. The same holds for the statistics of China's bureau without a planned day above. What was missing follows once the list is up to date. When the statement on a decision cannot be read, the target range stands as the Federal Reserve's page has it, with the day since when.

## The Weekly

On Sunday it reads the last published file of each edition, our calendar and the stored record, and asks no other site. It names the releases that the briefs of its seven days listed for the first time. That is not the day they came out, and the post does not say so: a release that was missed for a week is listed late. Below the list stand the gaps of each day, down to the statistic, also when a later brief closed them, and the days for which there is no brief on record. A release whose listing time was lost is named as such, and counted in no week. A file that was made after the Weekly's own moment, as one can be when a past week is written again, is not used. The AI's calls stand in it only for a week that has one, with the score up to the last day of that week. What the calendar plans for the next seven days stands apart, as planned.

## Dashboard contract

Each new edition file uses `schemaVersion: 3` and is stored at `docs/data/latest-us.json` or `docs/data/latest-cn.json`.

| Field | Contract |
|---|---|
| `edition`, `generatedAt`, `dateLabel` | Expected edition and real ISO UTC generation timestamp |
| `phase` | `beta`, for the tag beside the project's name. It does not depend on the record |
| `health` | `OK`, or `DEGRADED` with the names of the figures that are missing |
| `figures` | The numbers themselves, each with its day or period (`2026-12-29`, `2026-11`, `2026-Q3`, `2025`), and nothing that has no definition |
| `sections` | The same figures in words, in fixed order: rates, stress (US only), markets, economy, annual background (China only), pages to look things up, the record. Each row has its label, its value with the unit, and its day or period. The gate writes them again from `figures` |
| `officialReleases` | The outcome (`delivered`, `quiet`, `partial`, `failed`), who was read and settled (`checked`) and who was not (`gaps`), which of the brief's figures are left out, and why (`pending`: `unread`, `held`, `due`, `open`, `older`), the lines under the list, each release with its period, publisher, day, text and link, and the record the next brief reads. `published` is null where the publisher does not say when the release came out |
| `trackRecord`, `history` | The record of the AI's daily calls as it stood when they were paused, in counts, with each call and its result, and without any market change |
| `credits` | Every publisher that supplied something: the names of its shown figures, each with the publisher's page for it, then its site, and its licence, day of access or sentence where it asks for one. The page is that of the figure's own release or month where the brief knows it (`page` in `figures`). A name says so where the page shows whichever release is the newest, a list of all of them, or only leads to the file with the month's figure |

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
