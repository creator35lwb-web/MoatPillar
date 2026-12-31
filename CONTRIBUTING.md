# Contributing to MoatPillar

Thank you for your interest in MoatPillar. It is a free daily brief on the US and China markets for value investors, published on [Telegram](https://t.me/MoatPillar) and on a [dashboard](https://creator35lwb-web.github.io/MoatPillar/). Help is welcome from anyone who shares that aim: designers, developers, writers, and readers who spot something wrong.

MoatPillar is maintained by Alton ([@creator35lwb-web](https://github.com/creator35lwb-web)), working with a small team of AI coding agents. Alton sets the direction and decides what is merged. The agents write and review much of the code, and most of their commits name them as co-authors. Every pull request is reviewed with care, and credited once it is merged.

## Ways to help

You don't need to write code to help.

- **Tell us when something looks wrong.** If a number doesn't match its source, a sentence reads oddly, or the page breaks, [open an issue](https://github.com/creator35lwb-web/MoatPillar/issues/new/choose). To stay anonymous, use the [feedback form](https://forms.gle/UPscnXPE8oKkDHHx5) instead.
- **Suggest an idea.** Describe the problem it solves for readers. A clearer explanation, a better source or a missing indicator are all good starting points.
- **Improve the dashboard.** Work on the layout, readability, accessibility and design of the US and China pages. See [Working on the dashboard](#working-on-the-dashboard).
- **Improve the workflow code.** Fixes, tests and sources for the n8n pipeline. See [Working on the workflow code](#working-on-the-workflow-code).
- **Improve the documentation.** Fix a broken link, clarify a paragraph, or explain something better.
- **Build on it.** Run your own instance (see the [README](README.md#run-your-own-instance)), or build something new from the code under the [MIT license](LICENSE).

Issues labeled [`good first issue`](https://github.com/creator35lwb-web/MoatPillar/labels/good%20first%20issue) are a good place to start.

## What MoatPillar promises its readers

Every change keeps these promises:

- **It explains; it never forecasts.** No predictions, price targets or expected returns.
- **It is not financial advice.** No buy or sell signals, suggested allocations or stock picks. Readers draw their own conclusions.
- **Every figure names its source and its day.** It comes from a publisher that lets everyone reuse it, free of charge, and stands with the day or period it is about, so that a reader can look it up. That doesn't make it right: publishers revise their figures, and we make mistakes. [CREDITS.md](CREDITS.md) lists the publishers and their terms. For anything else the brief links to a free page.
- **Rules and AI are kept apart.** A reading by fixed rules never comes from the AI, and AI commentary cites the data behind each claim. Both are paused, because the figures they need may not be shown.
- **The record stands as published.** Past results are never rewritten, and a missed brief is never filled in later.

A change that breaks one of these promises can't be merged, however well it is built. If you're not sure, ask in an issue before you start.

## Before you start

- **Open an issue first** for anything bigger than a small fix, and describe what you'd like to change. A short conversation up front saves you from building something that can't be merged.
- **Check the open issues and pull requests,** so that two people don't do the same work. Say in the issue that you're working on it.
- **Keep each pull request to one topic.** Small pull requests are easier to review and quicker to merge.

## Working on the dashboard

The dashboard is a static page that GitHub Pages serves from `docs/`.

| Path | What it is |
|---|---|
| `docs/index.html` | The page structure |
| `docs/style.css` | The styles |
| `docs/app.js` | Loads the published data and builds the page |
| `docs/dashboard-state.mjs` | Works out whether the published data is up to date |
| `docs/assets/brand/` | The MoatPillar seal and icons |
| `docs/data/` | The published data, written by the workflow. Don't edit it by hand |
| `docs/archive/` | Archived track records, kept exactly as published |

To preview the page, serve the `docs/` folder with any local web server, for example:

```sh
python -m http.server 8000 --directory docs
```

Then open <http://localhost:8000/>. Opening `index.html` straight from your disk won't work: browsers stop a page opened that way from loading its data files.

When you change the dashboard:

- **Show the data exactly as published.** Text and numbers come from the data files unchanged. AI claims appear word for word, qualifiers included, because that is the text that passed the checks.
- **Keep every section.** Don't remove or hide a section of either edition unless an issue has agreed to it first.
- **Insert data as text.** Use `textContent` or `document.createTextNode` for anything that comes from the data, never `innerHTML`. The page displays text fetched from outside sources.
- **Keep the states visible.** Readers must be able to tell approved, withheld, stale and legacy content apart.
- **Color shows direction, not judgment.** A change is colored by its sign, up or down, whatever the indicator.
- **Keep it readable.** Aim for text of at least 12 px and a contrast ratio of at least 4.5:1 for body text ([WCAG 2.2](https://www.w3.org/TR/WCAG22/), level AA). Check the page at phone width and with the keyboard alone.
- **Use the official seal.** Take the seal and icons from `docs/assets/brand/`, and don't redraw or recolor them.
- **No trackers.** Don't add analytics, tracking or other third-party scripts. The page loads its own files and its web fonts, and nothing else.

Then [run the checks](#run-the-checks). The test suite includes checks on the dashboard files, such as the brand name and the share and feedback links. Add screenshots, before and after, at desktop and phone widths, to your pull request.

## Working on the workflow code

Read the [architecture](docs/ARCHITECTURE.md) before you change the publication path. The n8n workflow is generated from source files. Edit the source, then rebuild:

| Change | Source location |
|---|---|
| Code-node behavior | `src/n8n/` |
| Shared schema and attribution policy | `src/n8n/analysis-policy.js` |
| Workflow graph, configuration, schedules | `scripts/workflow-template.json` |
| Code-node mapping and ordered shared-source includes | `scripts/node-sources.json` |
| Shared source resolution for builds and tests | `scripts/node-source.mjs` |
| Shared analyst output constraints | `scripts/analysis-contract.txt` |
| Extra style points for the backup analyst | `scripts/analysis-contract-backup.txt` |
| Publication validation and monitoring | `.github/scripts/` and `.github/workflows/` |

Do not hand-edit only `marketpulse-workflow-CURRENT.json` or its manifest. Rebuild them from source and include the generated changes in your pull request.

Keep behavior shared between editions in the common runtime or fetching helpers. The resolver prepends declared dependencies once, then the edition wrapper. The builder checks syntax without executing node code and hashes every included source. Tests execute those same resolved bodies with mocked n8n dependencies.

### Adding or changing a figure

Bring five things in the pull request:

1. **A dated source.** The publisher's own page, file or data service, open to everyone and free of charge, that gives the day or period with each value.
2. **The basis for showing it.** The publisher's terms, with a link and the day you read them, that let everyone reuse the figure. They go into [CREDITS.md](CREDITS.md). Read them before the first request: some sites close themselves to programs.
3. **Its definition.** What is measured, in which unit, for which period and compared with what, how old it may get, and the lowest and highest number it can have. It goes into `src/n8n/brief-sections.js`.
4. **Its credit.** The words the publisher asks for, in `src/n8n/source-credits.js`.
5. **An example that must fail.** A test with an answer that looks right and is wrong: an old day, another unit, the column beside it. The brief then names the figure as missing.

The gate checks every published file against the same definition. A change of a label or a unit needs a step of its own while the running workflow still has the former words: see [Changing what a brief says](docs/ARCHITECTURE.md#changing-what-a-brief-says).

### Reporting a workflow problem

For a problem in the workflow or in your own installation, include the affected edition, expected and actual behavior, relevant timestamps, n8n and Node versions, and a small sanitized example.

Distinguish source fetch, model verification, Telegram delivery, repository publication, and Pages deployment. A stale dashboard alone does not establish that the host is offline or that Telegram failed.

Do not attach populated workflow exports, API keys, credential objects, subscriber identifiers, or raw execution dumps containing sensitive data.

## Run the checks

Use Node.js 22 from the repository root. The checks use only built-in Node modules and offline fixtures, so there is nothing to install:

```sh
node scripts/build-workflow.mjs
node --test tests/*.mjs
node scripts/build-workflow.mjs --check
node .github/scripts/validate-dashboard-data.mjs --allow-historical
git diff --check
```

On Windows, Git may list the two generated workflow files as changed after the build, with a warning that LF will be replaced by CRLF. If you didn't change the workflow sources, only the line endings differ, and there is nothing to commit.

The Node suite uses offline fixtures and mocked providers. Add focused regression coverage when changing a contract, numeric calculation, failure path, or persistent-state rule. Use realistic source formats and exercise both editions when they share behavior. Do not send live channel messages or modify a production workflow as part of an ordinary test run.

The validator accepts schema v3 and the schema v2 before it. A new figure needs its definition first: see [Adding or changing a figure](#adding-or-changing-a-figure). The historical flag recognizes only the frozen original snapshots, not arbitrary legacy input. Do not extend that allowlist to make new invalid data pass.

For monitoring changes, an observation-only check is available:

```sh
node .github/scripts/check-freshness.mjs
```

Offline checks do not validate container migrations, external credentials, provider behavior, or deployed Pages. State separately which installation checks were performed.

## Preserve the verification boundary

Commentary is either approved in full or withheld in full. The renderers must not fall back to raw model prose, silently drop unchecked excess claims, or invent unavailable evidence. Stable headline keys must survive filtering. Genuine zero values must remain distinguishable from missing data.

Approval means schema and citation availability were checked. Do not describe it as semantic fact checking, a guarantee against all numerical language, or investment-performance validation. Preserve the visible legacy/withheld/stale distinctions.

Changes to publication must retain validation of the artifact that Pages deploys. Changes to schedules must update monitor and dashboard deadlines together. Ledger changes must preserve historical records and document any change in scoring rules.

## Open a pull request

1. Fork the repository and create a branch from `main`.
2. Make your change and [run the checks](#run-the-checks).
3. Open a pull request and fill in the template: the problem, what changes for readers, how you checked it, and anything that still needs a check on a live installation. Link the issue if there is one. For early feedback, open it as a draft.

Keep credentials and deployment-specific values out of the patch. Preserve unrelated work and existing historical data.

What happens next:

- **Automated checks run.** A secret scan runs on every pull request. The tests and the data validation run when the change touches `docs/`, `src/`, `scripts/` or `tests/`. SonarCloud analyzes the code quality. On your first pull request, GitHub waits for the maintainer to approve these runs: a standard safeguard for public repositories, not a judgment on you.
- **Review.** The maintainer reviews the change, often with help from an AI review agent, and may ask for changes. The review looks at what the change does for readers, the promises above, and the checks.
- **Merge.** The maintainer decides what is merged.
- **After the merge.** A dashboard change goes live when GitHub Pages redeploys, which happens automatically. A change to the workflow code goes live only when the maintainer deploys it to the running installation. So neither a merged pull request nor a passing local test shows that production is running the new code.

## Using AI tools

MoatPillar is built with AI coding agents, and you're welcome to use AI tools too. Please:

- say in your pull request which tools you used, and for what;
- read and understand everything you submit, and run the checks yourself;
- submit only work you have the right to contribute;
- never paste secrets or anyone's personal data into an AI tool.

You are responsible for your contribution, however it was written.

## Credit

Everyone whose pull request is merged is credited in two places:

- **GitHub's [contributors list](https://github.com/creator35lwb-web/MoatPillar/graphs/contributors),** automatically, once your commits are on `main`. Commit with an email address that is linked to your GitHub account, or GitHub can't match your commits to you.
- **The README's [Contributing and credits](README.md#contributing-and-credits) section,** where the maintainer adds your name and what you contributed.

## License

MoatPillar is released under the [MIT license](LICENSE). By opening a pull request, you agree that your contribution is released under the same license.

Contributing is voluntary. A merged pull request is credited as described above. It doesn't create a paid role or any other commitment, on either side.

If you publish your own version of MoatPillar, please give it a different name and its own logo, so that readers don't mistake it for this project.

## Security

Please report security problems privately, never in a public issue. [SECURITY.md](SECURITY.md) explains how. If you come across a secret such as an API key, don't use it or copy it anywhere: report it privately, so that it can be revoked.

## How we work together

Everyone taking part in MoatPillar follows its [Code of Conduct](CODE_OF_CONDUCT.md), which also explains how to report a problem. In short: be kind, and assume good intent. Keep feedback specific and grounded in evidence. Harassment, insults and personal attacks aren't accepted anywhere in the project; the maintainer may remove them and block the people who post them.

MoatPillar has one maintainer, so a reply can take a few days. Thank you for your patience, and for helping.
