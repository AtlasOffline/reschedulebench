# Virtual venues · Paired prompt study

Would a clearer definition of *venue* help a calendar extractor distinguish an online move from another way to watch?

The design below records the original Grok study. The [five-model comparison](../evaluations/README.md) uses the same 18 cases and omits the two diagnostic repeats of case 41.

## Design fixed before collection

This is a follow-up to [case 41](../evaluations/grok-4.7/README.md) in the original Grok 4.7 run. We keep that run, its prompt and its score unchanged.

The [new set](virtual/notices.jsonl) consists of six fictional meetings. Each has three alternative updates, for **18 notice pairs per prompt**. Each update starts from the same original notice within its group. We send each pair in a fresh request.

| Update | Expected action | Count |
| --- | --- | ---: |
| The meeting moves exclusively to a named virtual room | Replace the venue, retain date and time | 6 |
| An optional livestream or remote viewing choice is added | Return an empty list | 6 |
| An overflow room shows the meeting | Return an empty list | 6 |

The [key](virtual/expected.jsonl) and [decision notes](virtual/RATIONALE.md) are for scoring only. An extractor that always abstains gets **12/18** and misses all six replacements.

[See Grok 4.7 results, tokens and offline replay](grok-4.7/README.md)

## One change to the instructions

The [clarified prompt](clarified.txt) adds the following two sentences to the [original prompt](../protocol/prompt.txt).

> A named virtual room counts as the venue when it replaces the original place to attend. Ignore a broadcast, livestream or overflow room that only adds a viewing option.

Everything else stays fixed. Each [request](../protocol/README.md) has one system prompt, one JSON user message containing just `before` and `after`, and the same [response schema](../protocol/response-schema.json). Case IDs are attached locally. No prior messages, examples or answers are sent.

- Use `x-ai/grok-4.7` through OpenRouter. Request temperature 0, `max_tokens: 2048`, streaming off, strict JSON schema, required parameters and `data_collection: "deny"`. Record the provider and model actually returned.
- Send both prompts for each case in ID order. The original goes first for odd case numbers, the clarification first for even numbers. Each prompt goes first three times within each update type.
- Retain the first valid answer, including the first pilot. Stop on failures, never interpret failure as an empty list, and disclose any failed or repeated requests. No retries based on correctness.
- After the 36 study requests, repeat the original case 41 once per prompt as a **separate diagnostic**, original first. This case inspired the clarification. It cannot add to either study score or replace its earlier result.
- Record reported prompt, cached input, completion, reasoning and total tokens and both finish reasons where available. Calculate non-reasoning completion tokens by subtraction only when both counts are present. Treat missing values as unknown.
- Compare exact schedules, false moves, misses and incorrect details. Count cases that improve, regress, pass under both prompts or fail under both prompts. Show results by update type to distinguish better recall from more false moves.

Six related families and one response per prompt per input make this a descriptive check. The cases were designed around a known difficulty. More examples and repeated runs would be needed to assess general performance.
