# RescheduleBench

**Did the meeting actually move?** A ferry panel is considering Thursday at 6 pm. The vote is next week. A clerk can publish that update today and leave the calendar alone.

RescheduleBench checks whether an extractor makes that distinction across 50 fictional pairs of meeting notices. It scores a file of predictions offline, so you can compare a parser, a model or a human baseline with the same rules.

## Try it

Use Node.js 24. No install, key or network access is needed.

```sh
node score.mjs examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
node score.mjs examples/abstain.jsonl
node --test
```

All three examples are **synthetic**. The correct file scores 50/50. The flawed file treats the proposed ferry meeting as final and produces this report.

```text
Correct: 49/50
False changes: 1 — nb-02
Missed changes: 0
Wrong details: 0
```

## Task

Give an extractor only [notices.jsonl](notices.jsonl). Each pair concerns one meeting. Propose one complete replacement schedule only if the update confirms a change to its date, start time or venue. Carry forward clearly unchanged details. A withdrawn option can coexist with a different confirmed change.

Use `"changes": []` for proposals, unresolved conditions, cancellations without a replacement, unrelated opening hours or an ambiguous date. The empty list means “no usable replacement,” even when the original meeting was canceled.

Write one UTF-8 JSON object per line for every ID, in any order. For example, these are two records from the synthetic correct file.

```jsonl
{"id":"nb-01","changes":[{"date":"2031-04-10","time":"19:15","location":"Wick Hall"}]}
{"id":"nb-02","changes":[]}
```

Use a real `YYYY-MM-DD` date, 24-hour local `HH:mm` and the exact, case-sensitive venue name without surrounding whitespace. Keep the fields exactly as shown. Missing, duplicate, unknown or malformed records, including blank lines, fail with exit 1 before any score. Valid runs exit 0.

The scorer joins by ID against [expected.jsonl](expected.jsonl). An extra schedule is a false change. An empty list where a replacement was required is a miss. A proposed replacement with incorrect details counts once and lists the mismatched fields. See the [answer notes](RATIONALE.md) for each decision.

## Evaluating an extractor

The 25 confirmed replacements and 25 cases without a usable replacement give the always-empty baseline 25/50 with 25 missed changes. This balanced sample illustrates specific failure modes. It does not estimate their frequency in real notices.

Use the [evaluation protocol](protocol/README.md) to run each pair independently and replay the score offline. IDs 01–06 are the original demonstration cases and 07–50 are the expansion. Report the two groups separately alongside the full score. The examples above are not model results.

## Contributing

Have a case that trips up an extractor? Share a fictional before/after pair, the expected schedule or empty list, and the wording that decides it. Run `node --test` before submitting changes. Keep local predictions under `local/`, which Git ignores.

## License

[MIT](LICENSE) covers the code, tests and synthetic examples.
