# RescheduleBench

**Did the meeting actually move?** Test whether an extractor can turn two notices into one confirmed replacement schedule, or leave the calendar alone.

Node.js 24 · No dependencies · Offline scoring · [MIT](LICENSE)

## Replay the results

```sh
node compare.mjs
node compare.mjs --html
node --test
```

Open `local/report.html` in a browser. Select a case, switch models, then compare the original and clarified prompts on the same virtual meeting. Use `node compare.mjs --json` for machine-readable results. All four commands run offline without a key.

![Offline report comparing the original prompt on 18 virtual meetings, with the hearing in Rowan Room selected](docs/comparison.png)

## Results · v1.1.0

| Model | Main | Virtual, original | Virtual, clarified | Main median | Main cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 50/50 | 18/18 | 18/18 | 1185 ms | $0.108718 |
| Gemini 4 Hydrogen | 50/50 | 17/18 | 18/18 | 2406.5 ms | $0.144368 |
| GPT-6.2 Sol | 50/50 | 17/18 | 18/18 | 863 ms | $0.049820 |
| Grok 4.7 | 49/50 | 15/18 | 18/18 | 2789.5 ms | $0.176456 |
| Qwen4 Max | 50/50 | 17/18 | 18/18 | 1682 ms | $0.037080 |

Four models missed [the same hearing](follow-up/virtual/notices.jsonl#L6) with the original prompt. The in-person portion was canceled, but the hearing continued online. All five identified the new venue when the prompt distinguished online-only attendance from optional viewing.

Each row covers 50 fictional pairs and the same 18 additional pairs under two prompts. Every error was a missed move. No model proposed a false change or gave incorrect details. The table reports median client time per call and total cost for the main set. Grok uses the earlier saved runs. Temperature support, routes and timing methods differ. One run on public examples offers limited evidence about performance elsewhere.

[All scores and study design](evaluations/README.md) · [The original miss](evaluations/README.md#why-test-virtual-venues) · [Optional paid evaluation](eval/README.md)

## Try your extractor

Pass only `before` and `after` from [notices.jsonl](notices.jsonl) to your extractor. Attach each ID locally. For a confirmed change to the date, local start time or venue, carry forward unchanged fields. Otherwise return an empty list, including for proposals and cancellations without replacements.

```jsonl
{"id":"nb-01","changes":[{"date":"2031-04-10","time":"19:15","location":"Wick Hall"}]}
{"id":"nb-02","changes":[]}
```

```sh
node score.mjs examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
node score.mjs --split local/predictions.jsonl
```

The **synthetic** examples score 50/50 and 49/50. The flawed one moves a meeting before the vote. Always returning an empty list scores [25/50](examples/abstain.jsonl).

Use UTF-8 JSONL with all 50 IDs in any order. The scorer requires an exact date, 24-hour time and case-sensitive venue. It reports false changes, missed changes and wrong details separately. Invalid, missing, unknown or duplicate records exit 1. Valid predictions exit 0 regardless of accuracy.

[Starter script](protocol/README.md) · [Answer key](expected.jsonl) · [Decision notes](RATIONALE.md) · [Virtual cases](follow-up/README.md)
