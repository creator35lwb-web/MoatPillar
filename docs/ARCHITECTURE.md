# MarketPulse architecture

This document describes the schema-v2 repository implementation. Deploying this code and importing the workflow are separate operator steps. Inspect actual deployed versions and publication timestamps; a source checkout or successful local test does not establish a live deployment.

## Workflow and source ownership

The generated export contains 46 nodes spanning US and China digests, fallback analysts, error/status notifications, and a weekly ledger summary. The workflow timezone is `Asia/Kuala_Lumpur`; US runs daily at 21:00 MYT, China runs weekdays at 16:30 MYT, and the weekly summary runs Sunday at 08:00 MYT.

The graph and node configuration live in [workflow-template.json](../scripts/workflow-template.json). [node-sources.json](../scripts/node-sources.json) maps Code nodes to editable files under [src/n8n](../src/n8n/) and declares ordered shared-source includes. [node-source.mjs](../scripts/node-source.mjs) resolves those bodies for both the builder and offline node tests. Shared runtimes hold combining, verification, and rendering behavior; shared fetching helpers handle common provider operations. Edition wrappers supply edition-specific configuration.

The builder embeds the shared policy in each verifier and output producer, appends [analysis-contract.txt](../scripts/analysis-contract.txt) to the four analyst prompts and [analysis-contract-backup.txt](../scripts/analysis-contract-backup.txt) to the two backup ones, checks node syntax without execution, and writes the export and manifest. The manifest hashes every included source file.

Edit those sources and rebuild. Editing only the generated JSON creates drift that `--check` rejects. Public exports are inactive and contain credential/destination placeholders, without runtime ledger state.

## Daily data flow

```mermaid
flowchart TD
    S[Edition schedule] --> F[Fetch market data and watchlist]
    F --> C[Combine source data and read prior ledger]
    C --> A[Primary analyst or fallback]
    C --> M[Merge fetched fields and model response]
    A --> M
    M --> V[Verify schema and citation availability]
    V --> T[Compose Telegram with approval recheck]
    V --> D[Prepare dashboard with approval recheck]
    T --> TG[Telegram delivery]
    D --> G[Commit edition JSON to repository]
    G --> Q[Tests, export check, and payload validation]
    Q --> P[Upload and deploy the validated Pages artifact]
    G --> W[Repository freshness monitor]
```

The two delivery branches have separate outcomes. A Telegram success does not establish GitHub publication or Pages deployment. Recover a failed publisher using its saved output where possible, instead of repeating an already-delivered digest.

Channel failures are not fully isolated: under the configured n8n execution order, Telegram runs first. If its retries are exhausted, the node's stop-on-error behavior can prevent the dashboard branch from running. Producer unit tests do not establish channel failure isolation.

## Verification boundary

The model response must be one JSON object with exactly:

```text
sentiment, confidence, claims, interpretation, wisdom
claims[]: claim, basedOn, direction
```

Sentiment is one of `Bullish`, `Cautiously Bullish`, `Neutral`, `Cautiously Bearish`, or `Bearish`. Confidence is `High`, `Medium`, or `Low`. Direction is `supports_bullish`, `supports_bearish`, or `neutral`.

The policy accepts one to six claims. It rejects missing fields, extra fields, malformed citations, unavailable evidence, unsupported enum values, excessive text, and numeric prose recognized by its conservative Unicode/English filter. Numeric fact strings must match the supported complete-value grammar; finding a numeric substring is insufficient. Known categorical facts such as the moving-average signal use explicit allowed values.

The verifier constructs `approvedAnalysis` and versioned `_verification` metadata. Raw response fields and legacy approval fields are not forwarded as commentary. Exceptions and validation failures produce a withheld result. Compose and Prepare independently reread and revalidate the approved object against the source fields they receive.

This is a **schema and attribution check**, not semantic fact checking. A claim can cite an available value while drawing an unsupported conclusion. Numerical wording outside the covered lexicon can escape its text filter, while benign text containing words such as “one” may be withheld. The product must disclose these limits.

Approved commentary then passes two editorial rules. `analysis-policy.js` removes sentences that advise a named audience ("investors should"), and `reader-instructions.js` removes sentences that command the reader ("Buy…", "When markets are fearful, look for…"). Both leave the sentence out of the paragraph or the optional closing line; in a claim, either one withholds the commentary, because a claim cannot be edited away from its evidence. `reader-instructions.js` also leaves out a closing line that names one of a short list of well-known investors ("Buffett advises…"), because no source is held for such sayings; a name that is not on the list still passes. Text is never reworded. These are word rules: an instruction phrased in a way they don't list can still pass.

Headline references retain their original `headline_N` identity when earlier items are missing. A reference must resolve to an actual bounded title. A source URL may be null; supplied links must use HTTP(S), and the dashboard labels unavailable links. Title existence does not validate the underlying story or the model's interpretation.

No brief since W77 has headlines: the place for them in the prompts reads "None" every day, and a claim that cites one is refused.

`source-credits.js` credits a source only when something in the brief came from it, so a source that failed, or answered with nothing usable, is not listed. When no source supplied anything, the post's source line reads "No usable data for this brief".

## Selected official releases

Since W77 each brief lists what the Federal Reserve, BLS (through FRED), BEA and the Census Bureau, or China's National Bureau of Statistics, published since the brief before. The list covers main statistics, and the decisions and meeting minutes of the Federal Reserve. It covers no company news and no other policy news. It is for readers only: no prompt contains it, and no reading, grade or ledger entry uses it.

- **Wording.** US releases are quoted from the publisher's feed, those of the BEA from its page for the statistic, and a policy decision from the Federal Reserve's statement of that day. The words count only where they begin as the publisher begins them on that statistic, for the whole country, and where they name the period of the release before any other. Where the BEA's name an estimate, or its page shows a rate beside them, those have to agree as well. For China a fixed English sentence carries the figure. One that only the release's own page gives, such as the PMI, counts only where the month of the title stands with it. A change is called one from a year earlier only where the bureau says so, of that statistic and that period, in the title or in the release itself. If the two disagree there is no figure. Without usable words the release is named, with its period, day and link.
- **Evidence.** A figure is quoted only with a link to the publisher's own website. A release that came without one is named, and the line says why its figures are left out.
- **Dates.** Each line carries its publisher and its day. A release after the close that the brief reports says so, and one that should have been in an earlier brief is marked as missed. A Chinese title without a year is about the period that had just ended, so "December" in January is the year before's. A period that is not over is never taken over. A release without a readable date or period is named below the list.
- **BEA.** Its feed lies in a folder that its server closes to programs, and holds only a part of its releases. So its two open pages, for GDP and for personal income, are read and judged one by one. A release counts when the page names the statistic, its period and its day, and once its hour has passed for certain: by the release's own page, which has to repeat title and day, by our calendar's entry for that day, or when the day is over in New York. Until then it is held, and tried again in the next brief. Only its own page gives an hour that the list may state: by a plan alone, the release stands under its day. A page is behind when a newer release was due since, by the day it names itself or by our calendar. A planned hour never proves a release; it only shows a gap.
- **Outcome.** `delivered` lists something. `quiet` means every publisher was read and settled, and had nothing new. `partial` means nothing was found, and something is left open. `failed` means nobody could be read, and stands apart from the notice about missing readings.
- **Gaps.** `checked` names who was read and settled, `gaps` who was not, down to the statistic for the BEA and the BLS. The lines under the list give the reason: not read, held, due and not on the page yet, or a page that does not say when the next release is due. They stand there also when other releases are listed.
- **Record.** Each published brief carries what the last 150 days of briefs listed, by statistic and period, and the next brief reads it from the repository, or from the website. So each release is listed once, also when its publisher gives it a new date, and one that was missed still follows. A publisher's later correction under the same period is not announced. When the record is out of reach or damaged the brief says that a release may be missing or repeated. A release that such a gap may hide says that it may repeat an earlier post.
- **Limits.** Each page of the BEA shows only its newest release. Of two estimates that come out between two briefs, the earlier one is not listed. The lists of the Federal Reserve, the Census Bureau and China's bureau do not say what is due, so a brief cannot tell that one of them has fallen behind. What was missing follows once the list is up to date.

## Dashboard contract

Each new edition file uses `schemaVersion: 2` and is stored at `docs/data/latest-us.json` or `docs/data/latest-cn.json`.

| Field | Contract |
|---|---|
| `edition`, `generatedAt` | Expected edition and real ISO UTC generation timestamp |
| `health` | Typed source-health status, missing sources, and quality flags |
| `facts` | Usable source values keyed by stable fact identifiers |
| `dashboard`, `screener`, `economic` | Displayed values agree with their published facts |
| `officialReleases` | Since W77: the outcome (`delivered`, `quiet`, `partial`, `failed`), who was read and settled (`checked`) and who was not (`gaps`), the lines under the list, each release with its period, publisher, day, text and link, and the record the next brief reads |
| `news` | Explicit stable headline keys, actual titles, and nullable source links; empty since W77 |
| `newsCoverage` | Before W77: the news source and its outcome (`delivered`, `empty`, `filtered`, `failed`, `unknown`); must agree with `news` and `sources` |
| `sources` | Names of the sources that supplied something in this brief |
| `analysis` | Approved qualitative content or the exact empty withheld sentinel |
| `verification` | Version, approval status, checked claim count, and reason codes |
| `history`, `trackRecord` | Retained historical ledger information; not retroactively approved |

For approved commentary, `checkedClaims` equals the complete published claim count and rejection reasons are empty. Withheld commentary uses sentiment `Unavailable`, empty confidence/interpretation/wisdom, no claims, and at least one reason code. Withheld output does not credit a model with published analysis.

Prepare skips dashboard publication for an outage or when no usable price-and-change market row exists. An index whose daily change was withheld, because its two closes could not be dated as consecutive sessions, keeps its row: the confirmed level is shown and the change reads `N/A`. The validator accepts such a row only under a matching `session` flag in `health.suspect`. A degraded run with usable market rows can publish available data, with commentary independently approved or withheld. Missing watchlist prior closes produce `N/A`, rather than a fabricated flat return; genuine unchanged prices retain a zero return.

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

The verifier records approved daily observations only with a finite positive benchmark session timestamp. Unknown-session runs cannot replace the latest timestamped prior. History is bounded, with same-day replacement and market-session guards.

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
