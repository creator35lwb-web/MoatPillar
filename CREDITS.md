# Credits and acknowledgments

MoatPillar (called MarketPulse until October 2026) builds on the work of many others. The people who build MoatPillar are named in the README's [Contributing and credits](README.md#contributing-and-credits) section. This page acknowledges the data, software and ideas the project relies on.

---

## Data sources

MoatPillar shows a figure only where its publisher lets everyone reuse it, free of charge, and only with the publisher's name and the day or period the figure is about. We read each publisher's own notice on 29 and 30 December 2026. This list says what we understood, and the notice itself decides. Each brief credits the publishers it used, and says which figures each of them supplied, with a link to where they stand. Where that page always shows the newest release, the credit says so: some weeks later it shows another one than the brief's.

| Publisher | What the briefs take from it | Its terms, as we read them |
|---|---|---|
| [US Department of the Treasury](https://home.treasury.gov/) | Treasury yields | A work of the US government, with a [feed](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed) meant for programs |
| [Federal Reserve](https://www.federalreserve.gov/) | Target range, broad dollar index, official releases | [In the public domain](https://www.federalreserve.gov/disclaimer.htm), unless marked otherwise |
| [US Bureau of Labor Statistics](https://www.bls.gov/) | Consumer prices, unemployment | Read through its [data service](https://www.bls.gov/developers/termsOfService.htm), with the day of access and its own sentence about the data |
| [US Bureau of Economic Analysis](https://www.bea.gov/) | GDP, official releases | [Free to use](https://www.bea.gov/help/faq/147) without specific permission |
| [US Census Bureau](https://www.census.gov/) | Official releases | Free to use, [cited as the source](https://www.census.gov/about/policies/citation.html) |
| [Office of Financial Research](https://www.financialresearch.gov/) | OFR Financial Stress Index | [No copyright claimed](https://www.financialresearch.gov/legal-notices/) for the work of its staff |
| [World Bank](https://data.worldbank.org/) | China's yearly GDP growth, and its yearly unemployment, an estimate modeled by the ILO; monthly prices of gold and oil | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [National Bureau of Statistics of China](https://www.stats.gov.cn/) | Consumer and producer prices, manufacturing PMI, official releases | [Free public use](https://www.stats.gov.cn/wzgl/202302/t20230217_1912857.html) with a visible credit, and without changing the meaning |
| [Ministry of Finance of China](https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=cn_ZH&nameType=1) (中华人民共和国财政部) | 10-year government bond yield | May be reprinted with the source named |
| [European Central Bank](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) | Euro reference rates, from which we calculate yuan per US dollar | [Free use](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) with the bank named, and a calculation called one |

None of these publishers endorses MoatPillar.

**Our own steps.** We calculate the yuan per US dollar, the difference between the two Treasury yields, the change in US consumer prices over twelve months, and the changes beside a figure. The rest stands as published, apart from rounding.

**Pages we link to and take no figure from:** [FRED](https://fred.stlouisfed.org/) (Federal Reserve Bank of St. Louis), the stock exchanges of [Shanghai](https://www.sse.com.cn/) and [Shenzhen](https://www.szse.cn/), and [China Securities Index](https://www.csindex.com.cn/).

**The calendar of scheduled releases** is built from the publishers' own schedules: [US Bureau of Labor Statistics](https://www.bls.gov/schedule/), [US Bureau of Economic Analysis](https://www.bea.gov/news/schedule), [Federal Reserve](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) and [National Bureau of Statistics of China](https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/). FRED is asked to confirm the dates of the Bureau of Labor Statistics, and nothing it answers is kept or shown. This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.

Briefs published before this list also used Yahoo Finance, FRED, multpl, Robert Shiller's data, CNN Fear & Greed, MarketWatch, Google News, China Securities Index, ChinaBond and China's National Interbank Funding Center.

---

## AI models

The AI commentary is paused. It was written by:

-   [Google Gemini](https://ai.google.dev/) (`gemini-3.8-flash`)
-   `openai/gpt-oss-120b` on [Groq](https://groq.com/), as the fallback

---

## Software and services

-   [n8n](https://n8n.io/) runs the workflow (Sustainable Use License).
-   [GitHub](https://github.com/) hosts the code and runs the checks, and GitHub Pages serves the dashboard.
-   [Telegram](https://telegram.org/) carries the daily brief.
-   [Newsreader](https://fonts.google.com/specimen/Newsreader), [IBM Plex Sans](https://fonts.google.com/specimen/IBM+Plex+Sans) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) set the dashboard's type. Google Fonts serves them, under the SIL Open Font License.
-   Google Forms collects anonymous feedback.

---

## Validation methodology

### VerifiMind-PEAS

MoatPillar was validated using the **VerifiMind-PEAS X-Z-CS RefleXion Trinity** methodology. This open-source framework ensures that AI-powered projects are innovative, ethical, and secure.

-   **Repository:** [github.com/creator35lwb-web/VerifiMind-PEAS](https://github.com/creator35lwb-web/VerifiMind-PEAS)
-   **License:** MIT
-   **Creator:** creator35lwb-web

### GODELAI

The architectural philosophy of MoatPillar aligns with the **GODELAI C-S-P (Compression → State → Propagation)** framework for wisdom-preserving AI systems.

-   **Repository:** [github.com/creator35lwb-web/godelai](https://github.com/creator35lwb-web/godelai)
-   **License:** MIT
-   **Creator:** creator35lwb-web

---

## History

-   The initial concept validation was performed using Google Gemini with the VerifiMind-PEAS methodology, which was then enhanced and formalized in this project.
-   Early versions were designed to run on [ClawCloud](https://www.clawcloud.com/)'s free tier, and used Groq's free tier with Llama models.
-   The free n8n cloud deployment guide was inspired by the n8n Chinese community's tutorial, [永久免费n8n云部署](https://n8nzh.com/docs/quick_start/freen8n/).

---

## Special thanks

-   The **VerifiMind-PEAS** and **GODELAI** communities, for providing the ethical and architectural frameworks.
-   The **n8n** community, for building an incredible open-source automation platform.
-   The **Groq** team, for providing fast, free LLM inference.
-   The data providers above, whose public data makes the brief possible.
-   All the individual investors seeking to level the playing field.

---

*MoatPillar: the facts, dated and sourced. The judgment is yours.*
