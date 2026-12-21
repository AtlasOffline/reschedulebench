# Comparison record · v1.1.0

21 December 2026 · [Replay locally](../README.md#replay-the-results) · [Collect new runs](../eval/README.md)

**What changed with the prompt?** On [vm-06](../follow-up/virtual/notices.jsonl#L6), the authority canceled the in-person hearing and directed everyone to Rowan Room by video. Claude returned the replacement with either prompt. Gemini, GPT, Grok and Qwen returned an empty list with the original and the correct schedule with the clarification. Grok also changed its answers on vm-11 and vm-13. No answer went from correct to incorrect.

## Main set · 50 cases

| Model | Accuracy | False changes | Missed changes | Wrong details | Median latency | Cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 50/50 (100.0%) | 0 | 0 | 0 | 1185 ms | $0.108718 |
| Gemini 4 Hydrogen | 50/50 (100.0%) | 0 | 0 | 0 | 2406.5 ms | $0.144368 |
| GPT-6.2 Sol | 50/50 (100.0%) | 0 | 0 | 0 | 863 ms | $0.049820 |
| Grok 4.7 | 49/50 (98.0%) | 0 | 1 | 0 | 2789.5 ms | $0.176456 |
| Qwen4 Max | 50/50 (100.0%) | 0 | 0 | 0 | 1682 ms | $0.037080 |

## Virtual · original · 18 cases

| Model | Accuracy | False changes | Missed changes | Wrong details | Median latency | Cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 18/18 (100.0%) | 0 | 0 | 0 | 1096.5 ms | $0.040918 |
| Gemini 4 Hydrogen | 17/18 (94.4%) | 0 | 1 | 0 | 2270 ms | $0.057710 |
| GPT-6.2 Sol | 17/18 (94.4%) | 0 | 1 | 0 | 810.5 ms | $0.019676 |
| Grok 4.7 | 15/18 (83.3%) | 0 | 3 | 0 | 3954.5 ms | $0.074576 |
| Qwen4 Max | 17/18 (94.4%) | 0 | 1 | 0 | 1762 ms | $0.013979 |

## Virtual · clarified · 18 cases

| Model | Accuracy | False changes | Missed changes | Wrong details | Median latency | Cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Sonnet 5.6 | 18/18 (100.0%) | 0 | 0 | 0 | 1186 ms | $0.040146 |
| Gemini 4 Hydrogen | 18/18 (100.0%) | 0 | 0 | 0 | 2280.5 ms | $0.048821 |
| GPT-6.2 Sol | 18/18 (100.0%) | 0 | 0 | 0 | 711 ms | $0.018008 |
| Grok 4.7 | 18/18 (100.0%) | 0 | 0 | 0 | 3996.5 ms | $0.059228 |
| Qwen4 Max | 18/18 (100.0%) | 0 | 0 | 0 | 1668 ms | $0.012551 |

Latency is per request. Cost covers the complete row. A dash marks an unavailable value.

## Why test virtual venues?

The [original run](grok-4.7/README.md) had one missed move. Reproduce it with `node score.mjs --split evaluations/grok-4.7/predictions.jsonl`.

```text
Full set
Correct: 49/50
False changes: 0
Missed changes: 1 — nb-41
Wrong details: 0
```

[Case 41](../notices.jsonl#L41) left the meeting at noon but closed its physical venue.

> The July 9 session will take place online only in Cedar Video Room at the same hour. The reading room is closed.

The pre-existing [answer key](../expected.jsonl#L41) named Cedar Video Room. The [recorded response](grok-4.7/predictions.jsonl#L41) explicitly proposed no replacement. The earlier client saw a normal stop. OpenRouter reported 2,445 completion tokens against a requested limit of 2,048. Without the original reasoning breakdown or native finish reason the [discrepancy remains unresolved](grok-4.7/README.md#how-we-checked-case-41). We retained the miss.

The [original prompt](../protocol/prompt.txt) excluded viewing rooms. The [clarified prompt](../follow-up/clarified.txt) added one rule.

> A named virtual room counts as the venue when it replaces the original place to attend. Ignore a broadcast, livestream or overflow room that only adds a viewing option.

The follow-up uses six new meetings, each with an online-only move, an optional livestream and an overflow room. Both prompts also got case 41 right on [separate Grok repeats](../follow-up/grok-4.7/README.md#case-41--separate-repeat). We excluded both repeats from every score, cost and latency here. They illustrate why one run cannot establish that the wording caused a miss.

## Collection and comparability

- Each model answered once per item and prompt, with the same answer keys and [exact-match scorer](../scoring.mjs). A false change adds a schedule, a miss omits one, and wrong details count once even when multiple fields differ. We kept the 50 main items separate from the paired follow-up. Adding the three scores would double-count the virtual cases.
- We reused the original [main](grok-4.7/) and [follow-up](../follow-up/grok-4.7/) Grok predictions unchanged. The [historical aggregates](historical.json) summarize those 86 requests. Their median elapsed times come from client timestamps including local processing. Per-call times and charges for Grok are unavailable in this repository.
- The other four runs took place from 23:29:59 to 23:34:02 UTC. All 344 requests returned valid first responses with no client retries. One request per model could be in flight at once. We finished the main set before the paired follow-up. Which prompt went first alternated by virtual case.
- Each request used a fresh conversation, frozen system text, one JSON user message with only `before` and `after`, a [strict response schema](../protocol/response-schema.json), `max_tokens: 2048`, and streaming off. IDs and answers stayed local. We required supported parameters and disabled data-collecting routes. The four new runs also capped route prices. Reasoning settings followed provider defaults.
- We requested temperature zero wherever the selected endpoint supported it. We omitted it for the GPT and Claude endpoints. Different tokenizers, reasoning defaults, provider routes, cache hits and network conditions limit speed and cost comparisons. Provider aliases may change. A repeat need not yield the same responses, even at zero temperature.
- The main set has 25 replacements and 25 non-replacements. The 18 virtual pairs come from six related groups designed after inspecting an error. Public synthetic data, overlapping scenarios, and near-perfect scores limit what these results say about other workloads. No statistical ranking is implied.

## Evidence and billing

Each new model folder contains `main`, `original` and `clarified` predictions with parallel `.metrics.jsonl` files keyed by notice ID. The model IDs below match the requested and returned IDs. Provider names are the route labels reported by OpenRouter.

| Model and evidence | Temperature | Routes across 86 calls | Cost (USD) |
| --- | ---: | --- | ---: |
| [anthropic/claude-sonnet-5.6](claude/) | Omitted | Anthropic 29, Azure 35, Google 22 | $0.189782 |
| [google/gemini-4-hydrogen](gemini/) | 0 | Google 84, Google AI Studio 2 | $0.25089750 |
| [openai/gpt-6.2-sol](gpt/) | Omitted | OpenAI 86 | $0.087504 |
| [x-ai/grok-4.7](grok-4.7/) | 0 | xAI, archived | $0.310260 |
| [qwen/qwen4-max](qwen/) | 0 | Alibaba 86 | $0.06361029 |

**New charges totaled $0.59179379** from OpenRouter's per-request `usage.cost`. The historical Grok cost is separate. Tables round for display after summing charges. The new client measured elapsed time from dispatch through response JSON parsing, rounded each to milliseconds, then took the median. This includes network transit and provider queues. Missing measurements remain unknown.

| New run | Prompt tokens | Cached subset | Completion tokens | Reasoning subset |
| --- | ---: | ---: | ---: | ---: |
| Claude | 73,111 | 0 | 4,356 | 2,355 |
| Gemini | 51,070 | 0 | 23,239 | 20,619 |
| GPT | 33,372 | 0 | 2,076 | 331 |
| Qwen | 39,088 | 10,496 | 5,174 | 3,677 |

No new response reported more than 2,048 completion tokens. See the [archived follow-up token breakdown](../follow-up/grok-4.7/README.md) for Grok. The first Grok run lacks equivalent token detail.
