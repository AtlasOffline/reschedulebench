# Grok 4.7 · When the meeting moves online

**15/18 with the original prompt · 18/18 with the clarification**

The clarification gave Grok one extra rule about the role of a room. It caught three additional moves to online-only venues. Both prompts correctly left the calendar unchanged for all 12 updates that added viewing options.

> A named virtual room counts as the venue when it replaces the original place to attend. Ignore a broadcast, livestream or overflow room that only adds a viewing option.

## What changed

| Type of update | Original correct | Clarified correct | Always empty |
| --- | ---: | ---: | ---: |
| Online room replaces the venue | 3/6 | 6/6 | 0/6 |
| Optional stream | 6/6 | 6/6 | 6/6 |
| Physical overflow room | 6/6 | 6/6 | 6/6 |
| **Total** | **15/18** | **18/18** | **12/18** |

All three disagreements were missed replacements under the [original prompt](../../protocol/prompt.txt). The [clarified prompt](../clarified.txt) recovered the exact date, time and room in each. Neither prompt produced a false move or an incorrect schedule.

| Case | What the update established | Correct replacement |
| --- | --- | --- |
| [vm-06](../virtual/notices.jsonl#L6) | The authority canceled the in-person hearing and moved comments online. | March 9, 2038 · 12:00 · Rowan Room |
| [vm-11](../virtual/notices.jsonl#L11) | Everyone joins by video. West Atrium is closed. | June 15, 2038 · 16:00 · Iris Room |
| [vm-13](../virtual/notices.jsonl#L13) | The panel released its booking and moved entirely online. | September 29, 2038 · 19:45 · Spruce Video Room |

For a close comparison, read [the three museum notices](../virtual/notices.jsonl#L10-L12). All three updates mention Iris Room. Only the middle one moves the trustees themselves. That distinction decides whether to change a calendar.

## Case 41 · Separate repeat

The [first evaluation](../../evaluations/grok-4.7/README.md) remains **49/50**. The original prompt missed that meeting on the first run. On this [separate repeat](diagnostic.json), **both prompts** moved it to Cedar Video Room on July 9, 2037 at noon. We excluded these two responses from the comparison above because the case inspired the clarification.

| Case 41 response | Correct | Prompt | Completion | Reasoning | Non-reasoning |
| --- | --- | ---: | ---: | ---: | ---: |
| Earlier run, original | No | 1,650 | 2,445 | Unknown | Unknown |
| Repeat, original | Yes | 1,650 | 1,405 | 1,377 | 28 |
| Repeat, clarified | Yes | 1,682 | 389 | 361 | 28 |

The original request produced different answers across runs at temperature zero. We cannot attribute the earlier miss to the prompt alone. The two repeats also cannot recover the missing token breakdown for that first request.

## Token breakdown · 18 new cases per prompt

| Measure | Original | Clarified |
| --- | ---: | ---: |
| Prompt tokens | 29,872 | 30,448 |
| Of which cached | 25,344 | 25,984 |
| Completion tokens | 8,808 | 6,218 |
| Of which reasoning | 8,663 | 6,001 |
| Non-reasoning completion | 145 | 217 |
| **Total tokens** | **38,680** | **36,666** |
| Median reasoning tokens per response | 276 | 300 |

The clarification used fewer reasoning tokens on all six online moves, totaling 2,734 versus 5,568. It used more on ten of the twelve viewing-only cases. That is why the overall reasoning total fell while the median rose.

The clearest example was [vm-11](tokens.jsonl#L21-L22). With the original prompt, 1,985 of 1,989 completion tokens were reasoning tokens. The answer was an empty list. With the clarification, 488 of 515 were reasoning tokens and the answer contained the full schedule. None of the 38 new completion counts exceeded 2,048.

[Per-request counts](tokens.jsonl) follow [OpenRouter’s usage fields](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens). We subtracted reasoning from completion to get non-reasoning tokens, and cached from prompt to get uncached input. These are subsets, so the total is prompt plus completion. No reasoning text is included.

## Method and limits

We froze the [study design](../README.md), [inputs](../virtual/notices.jsonl), [answer key](../virtual/expected.jsonl) and [scorer](../compare.mjs) in commit `aa1f16b2cbe1f21d2b41cbcd01404a42c35bfdd4` before collection. We alternated which prompt went first. Each ran first three times within each type of update. The model received just the system prompt and a single pair of notices. The local collector attached the ID after receiving the answer.

| Run detail | Recorded value |
| --- | --- |
| UTC | December 21, 2026 · 19:37:16 to 19:40:55 |
| Model and routing | OpenRouter returned `x-ai/grok-4.7` and provider xAI on all 38 requests |
| Generation | Temperature 0, requested `max_tokens` 2048, strict [JSON schema](../../protocol/response-schema.json), streaming off |
| Provider settings | `require_parameters: true`, `data_collection: "deny"` |
| Collection | 36 study requests plus 2 diagnostic requests, 38 valid responses, no failures or client retries |
| Finish statuses | OpenRouter `stop` and native `completed` for all 38 |

These 18 cases come from six fictional meetings designed around a known difficulty. Each prompt got one attempt per case. The result describes this sample. Testing more meeting types and repeated runs would help establish how reliably the clarification works.

## Replay offline

From the repository root, run the following command with Node.js 24. It pairs the [original predictions](original.jsonl) and [clarified predictions](clarified.jsonl) by ID. The clarified predictions match the key exactly. Both files were exported from the saved responses.

```sh
node follow-up/compare.mjs follow-up/grok-4.7/original.jsonl follow-up/grok-4.7/clarified.jsonl
```

<details>
<summary>Show the complete comparison</summary>

```text
Original prompt
Correct: 15/18
False changes: 0
Missed changes: 3 — vm-06, vm-11, vm-13
Wrong details: 0

Clarified prompt
Correct: 18/18
False changes: 0
Missed changes: 0
Wrong details: 0

Paired outcomes
Improved: 3 — vm-06, vm-11, vm-13
Regressed: 0
Both correct: 15 — vm-01, vm-02, vm-03, vm-04, vm-05, vm-07, vm-08, vm-09, vm-10, vm-12, vm-14, vm-15, vm-16, vm-17, vm-18
Both incorrect: 0
```

</details>
