# Municipal challenge · 48 notice pairs

An appeal trades times with a different case. The clerk then delays the afternoon slot by ten minutes. Which hearing moved, and where should a resident show up?

This set keeps the [original task](../protocol/README.md) and adds 48 fictional pairs. Each pair concerns one target meeting. Use only its two notices. The names, dockets, rules and dates are synthetic. You need no local ordinances, live calendar, holiday list or prior conversation.

## Inputs and answers

- [notices.jsonl](notices.jsonl) contains `id`, `before` and `after`. Send only the two texts to the extractor. Start a fresh conversation for each pair and prompt.
- [expected.jsonl](expected.jsonl) contains the answer key. Attach the ID locally and return an exact replacement date, local start time and venue, or an empty `changes` list. Keep unchanged fields. Use the full venue name supplied in the notices.
- [notes.jsonl](notes.jsonl) gives a category and a short explanation for each answer. Keep the notes and answer key out of the prompt.

The [scorer](../scoring.mjs) distinguishes false changes, missed changes and wrong details. A real cancellation, a conflict between equally authoritative notices or an unknown new venue can all require an empty list. An empty list means there is no complete confirmed replacement to propose. A failed request or an invalid response is never evidence for that decision.

## What changes the answer?

| Category | Decision to check | Examples |
| --- | --- | --- |
| Revisions | Follow amendments in force, even when printed newest first. | [Independent clauses](notices.jsonl#L33), [restored time](notices.jsonl#L46) |
| Date math | Carry clock changes across midnight, leap days and working days. | [Two delays](notices.jsonl#L4), [missing anchor](notices.jsonl#L37) |
| Conditions | Count only eligible entries and apply the stated cutoff. | [Over the threshold](notices.jsonl#L9), [exactly at it](notices.jsonl#L38) |
| Ambiguity | Distinguish a date resolved by evidence from one requiring a guess. | [Conflicting conventions](notices.jsonl#L15), [two slips](notices.jsonl#L39) |
| Linked hearings | Track the original docket when other appointments move. | [Time swap](notices.jsonl#L6), [new applicant](notices.jsonl#L30) |
| Virtual venues | Separate the actual place to participate from optional feeds and replays. | [Relay](notices.jsonl#L12), [withdrawn fallback](notices.jsonl#L20) |

Each category has four replacements and four empty answers, split evenly between odd and even IDs. This keeps the mix balanced when alternating which prompt goes first. Always returning an empty list scores **24/48**. Compare prompts on the same cases and report each separately. The eight examples per category illustrate specific failure modes. Their frequency does not estimate how often those problems occur in real notices.
