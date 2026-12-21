# RescheduleBench

[![Tests](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/AtlasOffline/reschedulebench/actions/workflows/test.yml)

**Does this update confirm a new date, time or venue?** Test a meeting extractor on 50 fictional notice pairs. The scorer reports false moves, missed moves and incorrect details separately.

Node.js 24 · Offline scoring · No dependencies or API key · [MIT](LICENSE)

Grok 4.7 got **[49/50](evaluations/grok-4.7/README.md)** right. It missed a meeting that moved online. On **18 new cases**, the [original prompt scored 15/18 and the clarified prompt scored 18/18](follow-up/grok-4.7/README.md).

## Replay the results

Run these commands from the repository root with Node.js 24. They score saved predictions offline. There is nothing to install beyond Node.js.

```sh
node score.mjs --split evaluations/grok-4.7/predictions.jsonl
node follow-up/compare.mjs follow-up/grok-4.7/original.jsonl follow-up/grok-4.7/clarified.jsonl
```

The first command shows the full score, followed by the original six cases and the 44 additions.

```text
Full set
Correct: 49/50
False changes: 0
Missed changes: 1 — nb-41
Wrong details: 0
```

The second command shows where the two prompts disagreed. The separate repeat of case 41 stays out of both follow-up scores.

[Try your extractor](#try-your-extractor) · [Compare synthetic examples](#two-ways-to-get-4950) · [Read the evaluation protocol](protocol/README.md)

## The meeting that moved without changing time

The ferry panel in [case 2](notices.jsonl#L2) was considering a new date. Members would vote the following week. Grok 4.7 returned `{"changes":[]}` and correctly left the meeting alone.

In [case 41](notices.jsonl#L41), the Tallowbank Library Trustees were due to meet at noon in North Reading Room. Then came this update.

> The July 9 session will take place online only in Cedar Video Room at the same hour. The reading room is closed.

Grok returned the same empty list. This time, the calendar would have sent people to a closed room. The date and time stayed put, but the venue changed. It was the **only miss in the [original 49/50 run](evaluations/grok-4.7/README.md)**.

### Was it a scoring error?

The [answer key](expected.jsonl#L41) already named Cedar Video Room before the run. The [saved prediction](evaluations/grok-4.7/predictions.jsonl#L41) contained an explicit empty list. Offline checks confirmed that the client rejected malformed or truncated replies and the scorer accepted the correct replacement.

One detail remains unresolved. OpenRouter reported 2,445 completion tokens against a request for 2,048. The first run did not retain a reasoning-token breakdown. We [documented the discrepancy](evaluations/grok-4.7/README.md#how-we-checked-case-41) and kept the original score.

### What happens if we clarify “venue”?

The [original prompt](protocol/prompt.txt) told the extractor to ignore viewing rooms and broadcast changes. What if a video room is now the only place to attend? We added two sentences to the [second prompt](follow-up/clarified.txt).

> A named virtual room counts as the venue when it replaces the original place to attend. Ignore a broadcast, livestream or overflow room that only adds a viewing option.

We wrote three possible updates for each of six new meetings and scored both prompts on the same 18 pairs. Grok 4.7 answered each once per prompt through OpenRouter.

| Correct decisions on the new cases | Original prompt | Clarified prompt |
| --- | ---: | ---: |
| Meeting moves entirely online | 3/6 | 6/6 |
| Optional livestream added | 6/6 | 6/6 |
| Overflow viewing room added | 6/6 | 6/6 |
| **Total** | **15/18** | **18/18** |

With the clarification, Grok caught three more moves and made no false changes. **Both prompts got case 41 right on a separate repeat.** We kept those two responses out of the scores because that case inspired the clarification. Six groups of related examples cannot tell us why the first run missed the library meeting or how often this would happen in practice.

[See the paired results and token breakdown](follow-up/grok-4.7/README.md) · [Inspect the study design](follow-up/README.md)

## Try your extractor

1. Read [notices.jsonl](notices.jsonl). Give the extractor just `before` and `after` for one meeting at a time. The [starter script](protocol/README.md) shows how to attach IDs locally.
2. Propose one complete replacement when the update confirms a different date, local start time or venue. Carry forward unchanged details. Use an empty list for proposals, withdrawn options, unresolved conditions, ambiguous dates, unrelated hours or cancellations without a replacement. A cancellation may still need a separate calendar action.
3. Save one UTF-8 JSON object per line in `local/predictions.jsonl`. Git ignores `local/`. The first two answers in the [synthetic correct example](examples/predictions.jsonl) look like this.

```jsonl
{"id":"nb-01","changes":[{"date":"2031-04-10","time":"19:15","location":"Wick Hall"}]}
{"id":"nb-02","changes":[]}
```

```sh
node score.mjs --split local/predictions.jsonl
```

Use a real `YYYY-MM-DD` date, 24-hour `HH:mm` time and the exact, case-sensitive venue name. The scorer matches all 50 IDs in any order. Missing, duplicate, unknown or malformed records fail with exit 1 before scoring. Valid input exits 0 even when predictions are wrong.

An extra schedule counts as a false change. A missing replacement counts as a miss. A wrong schedule counts once and lists the fields that differ. The [decision notes](RATIONALE.md) explain each label.

## Two ways to get 49/50

The **synthetic** flawed example moves the ferry meeting before the vote. It earns the same total as the original Grok run, with the opposite error.

```sh
node score.mjs examples/predictions.jsonl
node score.mjs examples/flawed.jsonl
node score.mjs examples/abstain.jsonl
```

| Synthetic file | Score | What it checks |
| --- | ---: | --- |
| [Correct](examples/predictions.jsonl) | 50/50 | Exact answer replay |
| [Flawed](examples/flawed.jsonl) | 49/50 | One false move in case 2 |
| [Always empty](examples/abstain.jsonl) | 25/50 | All 25 replacements missed |

These are public, fictional English cases. The balanced 50-case set helps compare errors across versions. Use fresh, unseen examples to estimate performance on real notices.

## Contributing

Share a fictional before/after pair, the expected replacement or empty list, and the wording that decides it. Keep personal information and private documents out of issues and test files.

Run `node --test` offline to check validation, scoring and both saved evaluations.

[MIT](LICENSE) covers the code, tests and synthetic examples.
