# Corrections

MoatPillar corrects published figures in the open. The original briefs, the daily data files and the track
record stay exactly as they were published. Each correction says what was wrong, what is right, where the
right figure comes from, and when the correction was made.

## 18 December 2026, addendum: the China brief of Friday 18 December

The [China brief of Fri 18 Dec](https://t.me/MoatPillar/807) was published before the fix below was running.
Three of its four index changes were measured from Wednesday's close instead of Thursday's. It is outside the
106 changes counted below.

| Index | Published | Correct | Closes used for the correct change |
|---|---|---|---|
| Shanghai Composite | -0.07% | **+0.10%** (wrong direction) | 3,619.74 on Fri 18 Dec, 3,616.04 on Thu 17 Dec |
| Shenzhen Component | -0.77% | -0.84% | 10,722.55 on Fri 18 Dec, 10,813.23 on Thu 17 Dec |
| Hang Seng | +0.23% | +0.61% | 22,006.64 on Fri 18 Dec, 21,872.67 on Thu 17 Dec |
| CSI 300 | -0.05% | -0.05% (right) | 3,990.70 on Fri 18 Dec, 3,992.54 on Thu 17 Dec |

Shanghai closed at 3,622.14 on Wednesday, 3,616.04 on Thursday and 3,619.74 on Friday. Against Wednesday,
Friday looks lower. Against Thursday, the day before, it rose.

- **AI commentary.** One sentence cited these figures: "Mainland benchmark equities closed lower with notable
  weakness across the growth-oriented Shenzhen exchange, while offshore equities in Hong Kong registered modest
  gains." Shanghai rose, so "closed lower" is too broad. Shenzhen's fall and Hong Kong's gain hold.
- **Track record.** No grade changes. China's call was graded on the CSI 300's -0.05%, which is right.
- **Sources.** Shanghai Stock Exchange, Shenzhen Stock Exchange and China Securities Index daily data, read on
  18 December. The Hang Seng's Thursday close is from HKEX's daily quotations. Its Friday close is the level
  in our brief; HKEX's report for that day was not yet published when this was written.

## 18 December 2026: index changes measured from the wrong close

**What was wrong.** We checked 106 comparable daily index changes across six indices, published from
21 November to 17 December 2026. Forty were measured from an older close than the previous trading session's.
Eleven of them showed the wrong direction. The index levels agreed with the official closes to within 0.01
index point. Only the percentage changes were wrong. Our price source's "previous close" was not always the
previous trading session's close, and our code did not check its date.

- US edition: 2 of 34 changes (S&P 500 and Dow Jones, 17 each).
- China edition: 38 of 72 changes, in 13 briefs. Shanghai Composite 12 of 18, Shenzhen Component 13 of 18,
  Hang Seng 13 of 18. The CSI 300 was right in all 18.

We checked the briefs from 21 November onward. Earlier briefs used the same method and may hold the same kind
of error. We plan to check them and will add what we find here.

**What we changed.** The fix ([PR #175](https://github.com/creator35lwb-web/MoatPillar/pull/175) and
[PR #178](https://github.com/creator35lwb-web/MoatPillar/pull/178)) measures every index change from the
previous trading session's close and checks both dates against that exchange's own calendar. The price must
be the final one of the exchange's latest closed session. A change that cannot be confirmed reads N/A with a data-check note. It is not given to the AI
commentary, and no call is graded on it.

**Track record.** In the period checked, one grade used a wrong figure. The US call of Tue 15 Dec (Cautiously
Bearish) was graded on the S&P 500's move that day, published as -2.44%. The correct move is -1.30%. The call
was a hit either way, so the grade stands. From the Weekly of 20 December, the Weekly shows the corrected
figure beside the original. China's calls are graded on the CSI 300, whose changes were all correct.

**AI commentary.** In 13 of these briefs, the approved AI commentary cited at least one wrong figure, in 14
sentences. Read against the correct figures, 5 of those sentences are wrong, 1 overstates a move and 1 is too
broad. The table lists these seven. We reviewed only sentences that cited an affected figure.

| Brief | Sentence | With the correct figures |
|---|---|---|
| [CN, Thu 26 Nov](https://t.me/MoatPillar/766) | "Mainland equity indices experienced pronounced selling pressure, led by steep declines in broad domestic composite and component benchmarks." | Wrong. Shanghai +0.01% and Shenzhen -0.02%: both flat. |
| [CN, Wed 2 Dec](https://t.me/MoatPillar/777) | "Mainland Chinese equity benchmarks and Hong Kong shares extended losses alongside weak manufacturing purchasing managers index data." | Too broad. The CSI 300 and the Hang Seng fell, but Shanghai +0.40% and Shenzhen +0.55% rose. |
| [CN, Thu 3 Dec](https://t.me/MoatPillar/779) | "Mainland index slipped while Shanghai and Shenzhen composites posted modest gains." | Wrong. Shanghai -0.10% and Shenzhen -0.25%: both fell. |
| [CN, Wed 9 Dec](https://t.me/MoatPillar/790) | "The blue-chip index retreated while broader mainland bourses recorded mild gains." | Wrong. Shanghai -0.12% and Shenzhen -0.94%: both fell. |
| [CN, Fri 11 Dec](https://t.me/MoatPillar/794) | "Onshore benchmark indices and Hong Kong equities softened, while mainland growth shares showed mild divergence." | Wrong. Shenzhen fell 1.03%, more than the others. |
| [CN, Thu 17 Dec](https://t.me/MoatPillar/805) | "Offshore equities in Hong Kong suffered notable losses while mainland bourses showed mixed performance with Shenzhen advancing and Shanghai sliding." | Overstated. Hang Seng -0.38%. The rest holds. |
| [US, Thu 17 Dec](https://t.me/MoatPillar/806) | "Major equity benchmarks showed conflicting paths as broad equities rebounded while industrial shares retreated." | Wrong. The Dow rose 0.43%, so both benchmarks rose. |

**Sources.** Each correct change is the session's official close against the previous trading session's
official close.

- S&P 500 and Dow Jones Industrial Average: S&P Dow Jones Indices, via FRED (series SP500 and DJIA).
- Shanghai Composite: Shanghai Stock Exchange daily data.
- Shenzhen Component: Shenzhen Stock Exchange daily data.
- Hang Seng Index: HKEX daily quotations.

### US edition

| Session | Index | Published | Correct | Closes used for the correct change | Brief |
|---|---|---|---|---|---|
| Tue 15 Dec | S&P 500 | -2.44% | -1.30% | 6,893.46 on Tue 15 Dec, 6,984.58 on Mon 14 Dec | [US brief, Wed 16 Dec](https://t.me/MoatPillar/804) |
| Wed 16 Dec | Dow Jones | -1.20% | **+0.43%** (wrong direction) | 47,916.42 on Wed 16 Dec, 47,713.51 on Tue 15 Dec | [US brief, Thu 17 Dec](https://t.me/MoatPillar/806) |

### China edition

| Session | Index | Published | Correct | Closes used for the correct change | Brief |
|---|---|---|---|---|---|
| Tue 24 Nov | Shanghai Composite | +0.41% | +0.27% | 3,548.37 on Tue 24 Nov, 3,538.95 on Mon 23 Nov | [CN brief, Tue 24 Nov](https://t.me/MoatPillar/762) |
| Tue 24 Nov | Shenzhen Component | +1.63% | **-0.29%** (wrong direction) | 10,423.60 on Tue 24 Nov, 10,454.37 on Mon 23 Nov | [CN brief, Tue 24 Nov](https://t.me/MoatPillar/762) |
| Tue 24 Nov | Hang Seng | -0.85% | -0.73% | 22,219.65 on Tue 24 Nov, 22,383.74 on Mon 23 Nov | [CN brief, Tue 24 Nov](https://t.me/MoatPillar/762) |
| Wed 25 Nov | Shanghai Composite | -1.77% | -2.03% | 3,476.47 on Wed 25 Nov, 3,548.37 on Tue 24 Nov | [CN brief, Wed 25 Nov](https://t.me/MoatPillar/764) |
| Wed 25 Nov | Shenzhen Component | -3.52% | -3.24% | 10,086.36 on Wed 25 Nov, 10,423.60 on Tue 24 Nov | [CN brief, Wed 25 Nov](https://t.me/MoatPillar/764) |
| Wed 25 Nov | Hang Seng | -1.87% | -1.14% | 21,966.01 on Wed 25 Nov, 22,219.65 on Tue 24 Nov | [CN brief, Wed 25 Nov](https://t.me/MoatPillar/764) |
| Thu 26 Nov | Shanghai Composite | -2.01% | **+0.01%** (wrong direction) | 3,476.88 on Thu 26 Nov, 3,476.47 on Wed 25 Nov | [CN brief, Thu 26 Nov](https://t.me/MoatPillar/766) |
| Thu 26 Nov | Shenzhen Component | -3.26% | -0.02% | 10,084.04 on Thu 26 Nov, 10,086.36 on Wed 25 Nov | [CN brief, Thu 26 Nov](https://t.me/MoatPillar/766) |
| Thu 26 Nov | Hang Seng | +0.03% | +1.19% | 22,226.88 on Thu 26 Nov, 21,966.01 on Wed 25 Nov | [CN brief, Thu 26 Nov](https://t.me/MoatPillar/766) |
| Fri 27 Nov | Shenzhen Component | +7.21% | +7.24% | 10,814.02 on Fri 27 Nov, 10,084.04 on Thu 26 Nov | [CN brief, Fri 27 Nov](https://t.me/MoatPillar/768) |
| Fri 27 Nov | Hang Seng | +3.32% | +2.11% | 22,694.77 on Fri 27 Nov, 22,226.88 on Thu 26 Nov | [CN brief, Fri 27 Nov](https://t.me/MoatPillar/768) |
| Wed 2 Dec | Shanghai Composite | -0.18% | **+0.40%** (wrong direction) | 3,667.76 on Wed 2 Dec, 3,653.22 on Tue 1 Dec | [CN brief, Wed 2 Dec](https://t.me/MoatPillar/777) |
| Wed 2 Dec | Shenzhen Component | -0.82% | **+0.55%** (wrong direction) | 11,062.43 on Wed 2 Dec, 11,001.46 on Tue 1 Dec | [CN brief, Wed 2 Dec](https://t.me/MoatPillar/777) |
| Wed 2 Dec | Hang Seng | -1.04% | -0.60% | 22,663.35 on Wed 2 Dec, 22,800.89 on Tue 1 Dec | [CN brief, Wed 2 Dec](https://t.me/MoatPillar/777) |
| Thu 3 Dec | Shanghai Composite | +0.30% | **-0.10%** (wrong direction) | 3,664.02 on Thu 3 Dec, 3,667.76 on Wed 2 Dec | [CN brief, Thu 3 Dec](https://t.me/MoatPillar/779) |
| Thu 3 Dec | Shenzhen Component | +0.31% | **-0.25%** (wrong direction) | 11,035.20 on Thu 3 Dec, 11,062.43 on Wed 2 Dec | [CN brief, Thu 3 Dec](https://t.me/MoatPillar/779) |
| Thu 3 Dec | Hang Seng | -1.16% | -0.56% | 22,536.62 on Thu 3 Dec, 22,663.35 on Wed 2 Dec | [CN brief, Thu 3 Dec](https://t.me/MoatPillar/779) |
| Fri 4 Dec | Shanghai Composite | -1.34% | -1.24% | 3,618.69 on Fri 4 Dec, 3,664.02 on Thu 3 Dec | [CN brief, Fri 4 Dec](https://t.me/MoatPillar/781) |
| Fri 4 Dec | Shenzhen Component | -3.27% | -3.03% | 10,701.06 on Fri 4 Dec, 11,035.20 on Thu 3 Dec | [CN brief, Fri 4 Dec](https://t.me/MoatPillar/781) |
| Fri 4 Dec | Hang Seng | -1.72% | -1.17% | 22,272.52 on Fri 4 Dec, 22,536.62 on Thu 3 Dec | [CN brief, Fri 4 Dec](https://t.me/MoatPillar/781) |
| Tue 8 Dec | Shanghai Composite | +0.58% | +1.08% | 3,639.59 on Tue 8 Dec, 3,600.62 on Mon 7 Dec | [CN brief, Tue 8 Dec](https://t.me/MoatPillar/788) |
| Tue 8 Dec | Shenzhen Component | +0.63% | +1.59% | 10,768.18 on Tue 8 Dec, 10,599.24 on Mon 7 Dec | [CN brief, Tue 8 Dec](https://t.me/MoatPillar/788) |
| Tue 8 Dec | Hang Seng | +1.26% | +0.90% | 22,552.78 on Tue 8 Dec, 22,351.86 on Mon 7 Dec | [CN brief, Tue 8 Dec](https://t.me/MoatPillar/788) |
| Wed 9 Dec | Shanghai Composite | +0.96% | **-0.12%** (wrong direction) | 3,635.07 on Wed 9 Dec, 3,639.59 on Tue 8 Dec | [CN brief, Wed 9 Dec](https://t.me/MoatPillar/790) |
| Wed 9 Dec | Shenzhen Component | +0.64% | **-0.94%** (wrong direction) | 10,667.45 on Wed 9 Dec, 10,768.18 on Tue 8 Dec | [CN brief, Wed 9 Dec](https://t.me/MoatPillar/790) |
| Wed 9 Dec | Hang Seng | +0.41% | **-0.49%** (wrong direction) | 22,443.29 on Wed 9 Dec, 22,552.78 on Tue 8 Dec | [CN brief, Wed 9 Dec](https://t.me/MoatPillar/790) |
| Thu 10 Dec | Shanghai Composite | +0.36% | +0.49% | 3,652.71 on Thu 10 Dec, 3,635.07 on Wed 9 Dec | [CN brief, Thu 10 Dec](https://t.me/MoatPillar/792) |
| Thu 10 Dec | Shenzhen Component | +0.25% | +1.20% | 10,795.10 on Thu 10 Dec, 10,667.45 on Wed 9 Dec | [CN brief, Thu 10 Dec](https://t.me/MoatPillar/792) |
| Thu 10 Dec | Hang Seng | -0.57% | -0.08% | 22,424.43 on Thu 10 Dec, 22,443.29 on Wed 9 Dec | [CN brief, Thu 10 Dec](https://t.me/MoatPillar/792) |
| Fri 11 Dec | Shanghai Composite | -0.16% | -0.65% | 3,629.10 on Fri 11 Dec, 3,652.71 on Thu 10 Dec | [CN brief, Fri 11 Dec](https://t.me/MoatPillar/794) |
| Fri 11 Dec | Shenzhen Component | +0.16% | **-1.03%** (wrong direction) | 10,684.36 on Fri 11 Dec, 10,795.10 on Thu 10 Dec | [CN brief, Fri 11 Dec](https://t.me/MoatPillar/794) |
| Fri 11 Dec | Hang Seng | -0.96% | -0.88% | 22,227.41 on Fri 11 Dec, 22,424.43 on Thu 10 Dec | [CN brief, Fri 11 Dec](https://t.me/MoatPillar/794) |
| Tue 15 Dec | Shanghai Composite | -0.04% | -0.14% | 3,627.56 on Tue 15 Dec, 3,632.59 on Mon 14 Dec | [CN brief, Tue 15 Dec](https://t.me/MoatPillar/801) |
| Tue 15 Dec | Shenzhen Component | +0.82% | +0.21% | 10,771.87 on Tue 15 Dec, 10,748.88 on Mon 14 Dec | [CN brief, Tue 15 Dec](https://t.me/MoatPillar/801) |
| Tue 15 Dec | Hang Seng | -0.45% | -0.92% | 22,126.36 on Tue 15 Dec, 22,332.37 on Mon 14 Dec | [CN brief, Tue 15 Dec](https://t.me/MoatPillar/801) |
| Thu 17 Dec | Shanghai Composite | -0.46% | -0.17% | 3,616.04 on Thu 17 Dec, 3,622.14 on Wed 16 Dec | [CN brief, Thu 17 Dec](https://t.me/MoatPillar/805) |
| Thu 17 Dec | Shenzhen Component | +0.60% | +0.07% | 10,813.23 on Thu 17 Dec, 10,806.19 on Wed 16 Dec | [CN brief, Thu 17 Dec](https://t.me/MoatPillar/805) |
| Thu 17 Dec | Hang Seng | -2.06% | -0.38% | 21,872.67 on Thu 17 Dec, 21,956.81 on Wed 16 Dec | [CN brief, Thu 17 Dec](https://t.me/MoatPillar/805) |
