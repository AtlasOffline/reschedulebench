# RescheduleBench

[![Tests](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml)

**Did the meeting actually move?** Give an extractor an original notice and an update. It must return a complete replacement schedule or leave the calendar alone.

[Published report](https://atlasoffline.github.io/reschedulebench/report.html) · [Offline HTML](docs/report.html) · [All scores](challenge/RESULTS.md) · [Failure analysis](challenge/FINDINGS.md) · [Dataset](challenge/README.md) · [MIT](LICENSE)

## v1.2 · The municipal challenge

A panel writes dates day first. Visitor passes use month first. Both say **08/09/2037**. Which date belongs on the public calendar?

Open [docs/report.html](docs/report.html) locally and select **Grok 4.7** to inspect `hard-18`. Original returned no change. Guided picked September 8 from the signed panel form and kept the 09:15 start at Oyster House. Expand **Compare all 10 models** to see how the other extractors handled the same evidence.

<a href="docs/report.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/challenge-dark.png">
    <img src="docs/challenge.png" alt="Case explorer showing Grok’s missed move with Original and the September 8 replacement with Guided">
  </picture>
</a>

Sort **Overview** by accuracy, latency or cost. **Prompt analysis** compares gains and losses. In **Case matrix**, select a cell to see both answers or use the arrow keys to move between cases. The moon button switches themes. Everything runs offline.

## Ten models, two prompts, 48 new pairs

[Original](protocol/prompt.txt) defines confirmed changes. [Guided](challenge/guided.txt) adds the virtual venue rule and checks for binding revisions, conditions and date arithmetic. Each model saw the same 48 pairs with each prompt. Always returning `[]` gets 24/48.

| Model | Original | Guided | Fixed | Regressed | Guided median | Guided USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Grok 4.7 | 47/48 | 48/48 | 1 | 0 | 10592 ms | $0.36687 |
| GPT-5.4 Mini | 25/48 | 26/48 | 5 | 4 | 636.5 ms | $0.02355 |
| GPT-5.4 Nano | 17/48 | 13/48 | 1 | 5 | 511.5 ms | $0.00652 |
| Gemini 3.5 Flash Lite | 31/48 | 30/48 | 4 | 5 | 547 ms | $0.00902 |
| Llama 4 Scout | 15/48 | 18/48 | 4 | 1 | 569 ms | $0.00251 |
| Qwen3.5 9B | 20/48 | 22/48 | 3 | 1 | 342.5 ms | $0.00204 |
| Qwen4 35B A3B | 42/48 | 44/48 | 5 | 3 | 1359.5 ms | $0.00617 |
| Claude Sonnet 5.6 | 48/48 | 48/48 | 0 | 0 | 1618 ms | $0.15296 |
| Mistral 5 Flash | 47/48 | 48/48 | 1 | 0 | 1452 ms | $0.00577 |
| DeepSeek V4.1 Flash | 45/48 | 46/48 | 1 | 0 | 1114.5 ms | $0.00322 |

Fixed and regressed count individual cases. Rows follow collection order. The median is elapsed time per request. Cost covers all 48 Guided calls per row. Both prompts together cost **$1.1539** across 960 requests.

**Grok 4.7 proposed no false moves** and scored 47/48 with Original and 48/48 with Guided. Its one gain used 3,577 reported completion tokens against 2,048 requested. Both prompts scored 39/39 on the subset where neither answer exceeded the request. [See the token breakdown](challenge/FINDINGS.md#token-accounting).

Seven models improved, two declined and Claude held at 48/48. Grok, Claude and Mistral tied on Guided. One response per setting on fictional data provides limited evidence about other workloads. Provider routes, reasoning defaults and supported settings varied.

## Replay offline

Use Node.js 24. No install, account or network access is needed.

```sh
node challenge.mjs          # Accuracy, errors, latency and cost
node challenge.mjs --html   # Open local/challenge.html
node challenge.mjs --json   # Individual predictions and metrics
node --test
```

For a new paid run, start with the [protocol and spending controls](challenge/METHOD.md). `node challenge/run.mjs` alone only prints the plan.

## Try your extractor

Read [the inputs](challenge/notices.jsonl) one pair at a time. Send only `before` and `after`. Attach the ID locally and save 48 JSONL rows in any order. These two examples show a valid empty answer and a confirmed midnight change.

```jsonl
{"id":"hard-01","changes":[]}
{"id":"hard-04","changes":[{"date":"2040-03-01","time":"00:25","location":"Plow Barn"}]}
```

```sh
node challenge.mjs --score local/predictions.jsonl
```

The scorer checks date, local start time and exact venue. It separates false changes, missed moves and wrong details. Missing, duplicate, unknown or malformed records fail validation. A cancellation without a firm replacement gets `[]`. Route cancellations to a separate review step.

<details>
<summary>Earlier study · 50 main cases and 18 virtual cases</summary>

[Five-model report](docs/v1.1.html) · [Original Grok miss and investigation](evaluations/README.md#why-test-virtual-venues) · [Scoring starter](protocol/README.md)

| Model | Main | Virtual, original | Virtual, clarified | Main median | Main cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 50/50 | 18/18 | 18/18 | 1185 ms | $0.108718 |
| Gemini 4 Hydrogen | 50/50 | 17/18 | 18/18 | 2406.5 ms | $0.144368 |
| GPT-6.2 Sol | 50/50 | 17/18 | 18/18 | 863 ms | $0.049820 |
| Grok 4.7 | 49/50 | 15/18 | 18/18 | 2789.5 ms | $0.176456 |
| Qwen4 Max | 50/50 | 17/18 | 18/18 | 1682 ms | $0.037080 |

The v1.1 scores and predictions are preserved. In `vm-06`, four models missed an online-only hearing with the original prompt. All five identified Rowan Room with the venue clarification. These separate cases do not enter the v1.2 scores.

```sh
node compare.mjs
node score.mjs examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
```

</details>
