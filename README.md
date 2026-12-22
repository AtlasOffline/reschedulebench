# RescheduleBench

[![Tests](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml)

**Did the meeting actually move?** Compare five models on 50 fictional notice pairs, or score your own extractor. The benchmark checks whether a new date, time or venue is confirmed.

**[Open the live report](https://atlasoffline.github.io/reschedulebench/report.html)** · [Offline copy](docs/report.html) · [How scoring works](protocol/README.md) · [MIT](LICENSE)

Try **Original → vm-06** to see how four models missed the same online hearing. The case review shows both prompts’ answers together. Select **Download HTML** in the live report to keep a copy that works offline. No account, installation or API calls are needed to explore the results.

[![Original and clarified answers for the same hearing in Rowan Room](docs/comparison.png)](https://atlasoffline.github.io/reschedulebench/report.html)

## Replay the results

With Node.js 24, run these commands from the repository root. No packages, network access or API key are needed.

```sh
node compare.mjs          # Markdown tables
node compare.mjs --html   # Rebuild local/report.html
node compare.mjs --json   # Scores and individual predictions
node --test
```

## Results · v1.1.0

| Model | Main | Virtual, original | Virtual, clarified | Main median | Main cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 50/50 | 18/18 | 18/18 | 1185 ms | $0.108718 |
| Gemini 4 Hydrogen | 50/50 | 17/18 | 18/18 | 2406.5 ms | $0.144368 |
| GPT-6.2 Sol | 50/50 | 17/18 | 18/18 | 863 ms | $0.049820 |
| Grok 4.7 | 49/50 | 15/18 | 18/18 | 2789.5 ms | $0.176456 |
| Qwen4 Max | 50/50 | 17/18 | 18/18 | 1682 ms | $0.037080 |

In [vm-06](follow-up/virtual/notices.jsonl#L6), the authority canceled the in-person portion of a hearing and moved all comments online. After the prompt distinguished a required online venue from an optional livestream, all five models identified Rowan Room.

The two virtual columns use the same 18 new pairs. Every error was a missed move. The main-set columns show median time per request and total cost for 50 requests. We preserved Grok’s earlier runs. Temperature support, routes and timing methods varied. These small public sets are useful for diagnosing errors and provide limited evidence about performance elsewhere.

[All scores and study design](evaluations/README.md) · [The original miss](evaluations/README.md#why-test-virtual-venues) · [Optional paid evaluation](eval/README.md)

## Try your extractor

Pass only `before` and `after` from [notices.jsonl](notices.jsonl) to your extractor. Attach each ID locally. For a confirmed change to the date, local start time or venue, carry forward unchanged fields. Otherwise return an empty list, including for proposals and cancellations without replacements.

```jsonl
{"id":"nb-01","changes":[{"date":"2031-04-10","time":"19:15","location":"Wick Hall"}]}
{"id":"nb-02","changes":[]}
```

```sh
node score.mjs --split examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
node score.mjs examples/abstain.jsonl
```

The **synthetic** examples score 50/50 and 49/50. The flawed one moves a meeting before the vote. Always returning an empty list scores [25/50](examples/abstain.jsonl).

Save your predictions as UTF-8 JSONL with all 50 IDs in any order, then run `node score.mjs local/predictions.jsonl`. The scorer requires an exact date, 24-hour time and case-sensitive venue. It reports false changes, missed changes and wrong details separately. Invalid, missing, unknown or duplicate records exit 1. Valid predictions exit 0 regardless of accuracy.

[Starter script](protocol/README.md) · [Answer key](expected.jsonl) · [Decision notes](RATIONALE.md) · [Virtual cases](follow-up/README.md)
