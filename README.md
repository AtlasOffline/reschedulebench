# RescheduleBench

**Did the meeting actually move?** A ferry panel is considering Thursday at 6 pm. The vote is next week. A clerk can publish that update today and leave the calendar alone.

RescheduleBench tests that decision on 50 fictional pairs of meeting notices. Use it to catch regressions when you change a calendar parser, swap models or revise an extraction prompt.

## Measured results

[Grok 4.7 scored 49/50](evaluations/grok-4.7/README.md) in one run through OpenRouter on December 21, 2026. It proposed no false changes and missed one move from a physical room to an online-only meeting. The [saved predictions](evaluations/grok-4.7/predictions.jsonl) replay offline with Node.js 24.

```sh
node score.mjs --split evaluations/grok-4.7/predictions.jsonl
```

**When does a video room replace the venue?** In a [separate follow-up](follow-up/grok-4.7/README.md), Grok scored **15/18** with the original prompt and **18/18** with a two-sentence clarification. Both prompts correctly ignored optional streams and overflow rooms. The three differences were meetings that moved entirely online.

```sh
node follow-up/compare.mjs follow-up/grok-4.7/original.jsonl follow-up/grok-4.7/clarified.jsonl
```

## Try the synthetic examples

Use Node.js 24. No install, key or network access is needed.

```sh
node score.mjs examples/flawed.jsonl
node score.mjs examples/predictions.jsonl
node score.mjs --split examples/abstain.jsonl
node --test
```

The first command treats the proposed ferry meeting as final and produces this report.

```text
Correct: 49/50
False changes: 1 — nb-02
Missed changes: 0
Wrong details: 0
```

These three files are **synthetic** demonstrations. The flawed example and the Grok run have the same total score. Their errors are different. One would send people to a tentative meeting. The other would leave the old room on the calendar.

| Example | All 50 | Original 6 | Added 44 | What went wrong |
| --- | ---: | ---: | ---: | --- |
| [Flawed](examples/flawed.jsonl) | 49/50 | 5/6 | 44/44 | One false change |
| [Answer key replay](examples/predictions.jsonl) | 50/50 | 6/6 | 44/44 | None |
| [Always return an empty list](examples/abstain.jsonl) | 25/50 | 4/6 | 21/44 | All 25 replacements missed |

## Task

Use [notices.jsonl](notices.jsonl) as input. Give the extractor only the `before` and `after` text for one meeting at a time. Propose one complete replacement schedule only if the update confirms a change to its date, start time or venue. Carry forward clearly unchanged details. A withdrawn option can coexist with a different confirmed change.

Use `"changes": []` for proposals, unresolved conditions, cancellations without a replacement, unrelated opening hours or an ambiguous date. The empty list means “no usable replacement.” A cancellation can still require a separate calendar action, which this task does not score.

Write one UTF-8 JSON object per line for every ID, in any order. For example, these are two records from the synthetic correct file.

```jsonl
{"id":"nb-01","changes":[{"date":"2031-04-10","time":"19:15","location":"Wick Hall"}]}
{"id":"nb-02","changes":[]}
```

Use a real `YYYY-MM-DD` date, 24-hour local `HH:mm` and the exact, case-sensitive venue name without surrounding whitespace. Keep the fields exactly as shown. Missing, duplicate, unknown or malformed records, including blank lines or repeated fields, fail with exit 1 before any score. Valid runs exit 0 even if some answers are wrong.

The scorer joins by ID against [expected.jsonl](expected.jsonl). An extra schedule is a false change. An empty list where a replacement was required is a miss. A proposed replacement with incorrect details counts once and lists the mismatched fields. See the [answer notes](RATIONALE.md) for each decision.

## Score your own extractor

Follow the [starter example and evaluation protocol](protocol/README.md). Save predictions under `local/`, which Git ignores. Run this from the project root to see the overall score and both groups.

```sh
node score.mjs --split local/predictions.jsonl
```

IDs `nb-01` through `nb-06` are the original examples. The 44 additions include a move across midnight, an activated backup venue and a one-week delay spanning leap day. The answer key is public. The 25/25 balance makes failures easy to compare, but it cannot tell you how often those situations occur in real notices.

## Contributing

Have a case that trips up an extractor? Share a fictional before/after pair, the expected schedule or empty list, and the wording that decides it. Run `node --test` before submitting changes.

## License

[MIT](LICENSE) covers the code, tests and synthetic examples.
