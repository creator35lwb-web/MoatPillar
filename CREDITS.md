# Credits and acknowledgments

MoatPillar (called MarketPulse until October 2026) builds on the work of many others. The people who build MoatPillar are named in the README's [Contributing and credits](README.md#contributing-and-credits) section. This page acknowledges the data, software and ideas the project relies on.

---

## Data sources

The workflow code in this repository fetches public data from these providers. The dashboard names the sources behind each brief.

**Both editions**

-   [Yahoo Finance](https://finance.yahoo.com/): prices of indices, commodities, currencies and watchlist stocks
-   [U.S. Bureau of Labor Statistics](https://www.bls.gov/schedule/), [U.S. Bureau of Economic Analysis](https://www.bea.gov/news/schedule), [Federal Reserve](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) and [National Bureau of Statistics of China](https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/): the dates of scheduled releases

**United States**

-   [FRED](https://fred.stlouisfed.org/), Federal Reserve Bank of St. Louis: economic indicators and the release calendar
-   [multpl](https://www.multpl.com/) and [Robert Shiller's data](https://shillerdata.com/): valuation measures
-   [CNN Fear & Greed Index](https://www.cnn.com/markets/fear-and-greed): market sentiment
-   [MarketWatch](https://www.marketwatch.com/): headlines

**China**

-   [World Bank](https://data.worldbank.org/): economic indicators
-   [National Bureau of Statistics of China](https://www.stats.gov.cn/): monthly releases
-   [China Securities Index](https://www.csindex.com.cn/): index valuation
-   [ChinaBond](https://yield.chinabond.com.cn/): government bond yields
-   [National Interbank Funding Center](https://www.chinamoney.com.cn/): the loan prime rate
-   [Google News](https://news.google.com/): headlines

---

## AI models

-   [Google Gemini](https://ai.google.dev/) (`gemini-3.8-flash`) writes the AI commentary.
-   [Groq](https://groq.com/) serves the fallback model, `openai/gpt-oss-120b`.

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

*MoatPillar: fixed rules for long-term value, AI for short-term clarity.*
