# RescheduleBench

**Did the meeting actually move?** A ferry panel is considering Thursday at 6 pm. The vote is next week. A clerk can publish that update today and leave the calendar alone.

RescheduleBench checks whether an extractor makes that distinction across six fictional pairs of meeting notices. It scores a file of predictions offline, so you can compare a parser, a model or a human baseline with the same rules.

## Try it

Use Node.js 24. No install or network access is needed.

```sh
node score.mjs examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
node --test
```

Both examples are **synthetic**. The first scores 6/6. The second treats the proposed ferry meeting as final and produces this report.

```text
Correct: 5/6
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

The scorer joins by ID against [expected.jsonl](expected.jsonl). An extra schedule is a false change. An empty list where a replacement was required is a miss. A proposed replacement with incorrect details counts once and lists the mismatched fields. Always returning empty lists scores 4/6, so check the misses. Six cases illustrate failure modes and cannot establish general accuracy.

## Contributing

Have a case that trips up an extractor? Share a fictional before/after pair, the expected schedule or empty list, and the wording that decides it. Run `node --test` before submitting changes. Keep local predictions under `local/`, which Git ignores.

## License

[MIT](LICENSE) covers the code, tests and synthetic examples.
