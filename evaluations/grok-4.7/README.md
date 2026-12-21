# Grok 4.7 · RescheduleBench

**49 of 50 correct (98%)** · 21 December 2026 · One run through OpenRouter

Grok returned the exact date, time and venue for 24 of 25 confirmed replacements. It correctly left all 25 other cases alone. The one miss was a library meeting that moved online.

## When a video room becomes the venue

In [case 41](../../notices.jsonl#L41), the meeting stays at noon. The place to attend changes.

> **Before** — The Tallowbank Library Trustees meet on July 9, 2037 at noon in North Reading Room.
>
> **After** — The July 9 session will take place online only in Cedar Video Room at the same hour. The reading room is closed.

| Source | Replacement |
| --- | --- |
| [Expected](../../expected.jsonl#L41) | July 9, 2037 · 12:00 · Cedar Video Room |
| [Grok](predictions.jsonl#L41) | `"changes": []` |

The [answer key](../../expected.jsonl#L41) treats Cedar Video Room as the replacement venue because attendance is **online only** and the physical room is closed. That rule predates the run. The [prompt](../../protocol/prompt.txt) tells the model to ignore viewing rooms and broadcast changes, but never explicitly distinguishes a virtual meeting venue from a room showing a feed. This was the only online-only move in the set. The miss could reflect that wording.

Two related cases passed. In [case 11](../../notices.jsonl#L11), Grok caught a move between physical rooms at the same hour. In [case 33](../../notices.jsonl#L33), it correctly ignored an extra room showing a live feed. In a [follow-up on 18 new cases](../../follow-up/grok-4.7/README.md), we compared the original prompt with a clarification about virtual venues. Both prompts answered case 41 correctly when we repeated it separately. The first score remains 49/50.

## Replay the score

From the repository root, use Node.js 24. The [saved predictions](predictions.jsonl) contain only the local case ID and the model’s structured answer. These commands run offline.

```sh
node score.mjs --split evaluations/grok-4.7/predictions.jsonl
node score.mjs --split examples/abstain.jsonl
```

| Cases | Method | Correct | False changes | Missed changes | Wrong details |
| --- | --- | ---: | ---: | ---: | ---: |
| Full set | Grok 4.7 | 49/50 | 0 | 1 | 0 |
| Full set | Always empty | 25/50 | 0 | 25 | 0 |
| Original six | Grok 4.7 | 6/6 | 0 | 0 | 0 |
| Original six | Always empty | 4/6 | 0 | 2 | 0 |
| Expansion | Grok 4.7 | 43/44 | 0 | 1 | 0 |
| Expansion | Always empty | 21/44 | 0 | 23 | 0 |

The [synthetic flawed example](../../examples/flawed.jsonl) also scores 49/50. Its error goes in the opposite direction. It moves a tentative meeting in case 2. Grok correctly declined that move.

## Run record

| Setting | Value |
| --- | --- |
| Benchmark revision | `41fe5a6cce415a6fcd622117bee9ea100a3bd160` |
| UTC window | 2026-12-21 19:08:04 to 19:12:01 |
| Requested and returned model | `x-ai/grok-4.7` on all 50 responses |
| Route | [OpenRouter](https://openrouter.ai/x-ai/grok-4.7) reported xAI for all 50 |
| Attempts | 50 requests, 50 valid responses, 0 failures, 0 client retries |
| Generation | Temperature 0, requested `max_tokens` 2048, streaming off |
| Format | Strict JSON schema using the [frozen response schema](../../protocol/response-schema.json) |
| Routing options | `require_parameters: true`, `data_collection: "deny"` |

Each request used the same [system prompt](../../protocol/prompt.txt) and one JSON object containing the original and revised notice. Requests were independent. The first response served as the pilot and was scored once. IDs were attached locally. The answer key, examples and other cases stayed out of the messages. See the [evaluation protocol](../../protocol/README.md).

### How we checked case 41

The original saved prediction and the scored row both contain an explicit empty list. The client required OpenRouter’s [normalized finish reason](https://openrouter.ai/docs/api-reference/overview) to be `stop` and rejected empty text, malformed JSON and length-truncated replies. We verified those paths offline. The reported score uses every first response unchanged.

OpenRouter reported **2,445 completion tokens** for case 41. We requested `max_tokens: 2048`. [OpenRouter’s completion count](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) can include reasoning tokens. [Grok’s native Chat Completions documentation](https://docs.grok.com/developers/rest-api-reference/inference/chat-completions) describes a visible-output limit for `max_completion_tokens`. That distinction could explain the difference. We did not record the upstream parameter mapping, native finish reason or reasoning-token count, so the cause remains unconfirmed.

This is a single run on 50 public, fictional English notice pairs. Half have a usable replacement. The score describes this set and prompt. It cannot establish reliability on a town’s notices or explain why the model missed case 41. Replaying the saved file reproduces the score. A new model call may return a different answer.
