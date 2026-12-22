# RescheduleBench v1.2.0 · Municipal challenge

| Model | Prompt | Exact | False moves | Misses | Wrong details | Invalid | Median | Cost (USD) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Grok 4.7 | original | 47/48 (97.9%) | 0 | 1 | 0 | 0 | 8881 ms | $0.391430 |
| Grok 4.7 | guided | 48/48 (100.0%) | 0 | 0 | 0 | 0 | 10592 ms | $0.366872 |
| GPT-5.4 Mini | original | 25/48 (52.1%) | 6 | 12 | 4 | 1 | 615 ms | $0.018127 |
| GPT-5.4 Mini | guided | 26/48 (54.2%) | 8 | 4 | 9 | 1 | 636.5 ms | $0.023554 |
| GPT-5.4 Nano | original | 17/48 (35.4%) | 10 | 8 | 12 | 1 | 489 ms | $0.005110 |
| GPT-5.4 Nano | guided | 13/48 (27.1%) | 11 | 3 | 17 | 4 | 511.5 ms | $0.006522 |
| Gemini 3.5 Flash Lite | original | 31/48 (64.6%) | 5 | 4 | 8 | 0 | 554 ms | $0.007299 |
| Gemini 3.5 Flash Lite | guided | 30/48 (62.5%) | 6 | 6 | 6 | 0 | 547 ms | $0.009023 |
| Llama 4 Scout | original | 15/48 (31.3%) | 16 | 0 | 15 | 2 | 489 ms | $0.001962 |
| Llama 4 Scout | guided | 18/48 (37.5%) | 15 | 1 | 13 | 1 | 569 ms | $0.002514 |
| Qwen3.5 9B | original | 20/48 (41.7%) | 6 | 13 | 9 | 0 | 352.5 ms | $0.001571 |
| Qwen3.5 9B | guided | 22/48 (45.8%) | 5 | 11 | 10 | 0 | 342.5 ms | $0.002037 |
| Qwen4 35B A3B | original | 42/48 (87.5%) | 1 | 2 | 1 | 2 | 1145 ms | $0.005723 |
| Qwen4 35B A3B | guided | 44/48 (91.7%) | 1 | 2 | 1 | 0 | 1359.5 ms | $0.006166 |
| Claude Sonnet 5.6 | original | 48/48 (100.0%) | 0 | 0 | 0 | 0 | 1627 ms | $0.134462 |
| Claude Sonnet 5.6 | guided | 48/48 (100.0%) | 0 | 0 | 0 | 0 | 1618 ms | $0.152956 |
| Mistral 5 Flash | original | 47/48 (97.9%) | 0 | 0 | 0 | 1 | 1730.5 ms | $0.006686 |
| Mistral 5 Flash | guided | 48/48 (100.0%) | 0 | 0 | 0 | 0 | 1452 ms | $0.005772 |
| DeepSeek V4.1 Flash | original | 45/48 (93.8%) | 0 | 1 | 0 | 2 | 1265 ms | $0.002944 |
| DeepSeek V4.1 Flash | guided | 46/48 (95.8%) | 0 | 0 | 0 | 2 | 1114.5 ms | $0.003216 |

Median latency per request. Cost covers all 48 attempts in each row, including invalid outputs.

## Paired outcomes · Original → Guided

- **Grok 4.7** · Improved hard-18 · Regressed none
- **GPT-5.4 Mini** · Improved hard-03, hard-04, hard-12, hard-28, hard-45 · Regressed hard-05, hard-21, hard-22, hard-31
- **GPT-5.4 Nano** · Improved hard-41 · Regressed hard-01, hard-07, hard-24, hard-32, hard-36
- **Gemini 3.5 Flash Lite** · Improved hard-14, hard-25, hard-30, hard-33 · Regressed hard-01, hard-08, hard-17, hard-18, hard-35
- **Llama 4 Scout** · Improved hard-09, hard-18, hard-24, hard-28 · Regressed hard-20
- **Qwen3.5 9B** · Improved hard-03, hard-23, hard-46 · Regressed hard-14
- **Qwen4 35B A3B** · Improved hard-06, hard-13, hard-23, hard-26, hard-44 · Regressed hard-18, hard-29, hard-34
- **Claude Sonnet 5.6** · Improved none · Regressed none
- **Mistral 5 Flash** · Improved hard-36 · Regressed none
- **DeepSeek V4.1 Flash** · Improved hard-06 · Regressed none

## Correct by category · Original → Guided

| Category | Cases | Grok 4.7 | GPT-5.4 Mini | GPT-5.4 Nano | Gemini 3.5 Flash Lite | Llama 4 Scout | Qwen3.5 9B | Qwen4 35B A3B | Claude Sonnet 5.6 | Mistral 5 Flash | DeepSeek V4.1 Flash |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Date math | 8 | 8 → 8 | 5 → 4 | 3 → 2 | 4 → 4 | 1 → 1 | 5 → 4 | 8 → 7 | 8 → 8 | 8 → 8 | 8 → 8 |
| Virtual venues | 8 | 8 → 8 | 5 → 7 | 6 → 6 | 8 → 7 | 7 → 6 | 4 → 5 | 7 → 8 | 8 → 8 | 8 → 8 | 8 → 8 |
| Ambiguity | 8 | 7 → 8 | 6 → 5 | 2 → 1 | 6 → 5 | 3 → 4 | 3 → 3 | 7 → 7 | 8 → 8 | 8 → 8 | 7 → 7 |
| Linked hearings | 8 | 8 → 8 | 3 → 2 | 1 → 0 | 6 → 7 | 1 → 1 | 2 → 3 | 5 → 7 | 8 → 8 | 7 → 8 | 6 → 7 |
| Conditions | 8 | 8 → 8 | 3 → 3 | 3 → 2 | 3 → 3 | 1 → 3 | 3 → 3 | 8 → 7 | 8 → 8 | 8 → 8 | 8 → 8 |
| Revisions | 8 | 8 → 8 | 3 → 5 | 2 → 2 | 4 → 4 | 2 → 3 | 3 → 4 | 7 → 8 | 8 → 8 | 8 → 8 | 8 → 8 |

## Which details failed?

Each pair of numbers is Original → Guided. A wrong replacement may fail more than one field.
The first two columns split exact matches by whether a replacement was expected.

| Model | Moves correct / 24 | Empty correct / 24 | Wrong date | Wrong time | Wrong venue |
| --- | ---: | ---: | ---: | ---: | ---: |
| Grok 4.7 | 23 → 24 | 24 → 24 | 0 → 0 | 0 → 0 | 0 → 0 |
| GPT-5.4 Mini | 7 → 10 | 18 → 16 | 3 → 5 | 3 → 6 | 0 → 1 |
| GPT-5.4 Nano | 4 → 3 | 13 → 10 | 6 → 7 | 7 → 11 | 2 → 6 |
| Gemini 3.5 Flash Lite | 12 → 12 | 19 → 18 | 4 → 4 | 4 → 3 | 4 → 2 |
| Llama 4 Scout | 8 → 10 | 7 → 8 | 7 → 5 | 12 → 10 | 4 → 4 |
| Qwen3.5 9B | 2 → 3 | 18 → 19 | 3 → 4 | 5 → 7 | 2 → 1 |
| Qwen4 35B A3B | 19 → 21 | 23 → 23 | 0 → 1 | 1 → 1 | 0 → 0 |
| Claude Sonnet 5.6 | 24 → 24 | 24 → 24 | 0 → 0 | 0 → 0 | 0 → 0 |
| Mistral 5 Flash | 23 → 24 | 24 → 24 | 0 → 0 | 0 → 0 | 0 → 0 |
| DeepSeek V4.1 Flash | 21 → 22 | 24 → 24 | 0 → 0 | 0 → 0 | 0 → 0 |

## Sensitivity and routing

The diagnostic column omits hard-06 and hard-23, where the target hearing is implicit.
The full scores above keep both. The diagnostic was added after seeing initial results.
Provider switches count pairs whose two responses had different reported route labels.
Above request counts responses over 2,048 completion tokens across both prompts.
Within request shows exact matches only on IDs where both answers stayed within that count.
This subset can select easier cases and varies by model. Keep the full scores for comparison.

| Model | Correct / 46, Original → Guided | Provider switches / 48 | Above request / 96 | Within request, Original → Guided |
| --- | ---: | ---: | ---: | ---: |
| Grok 4.7 | 45 → 46 | 0 | 12 | 39/39 → 39/39 |
| GPT-5.4 Mini | 24 → 25 | 0 | 0 | 25/48 → 26/48 |
| GPT-5.4 Nano | 17 → 13 | 0 | 0 | 17/48 → 13/48 |
| Gemini 3.5 Flash Lite | 29 → 28 | 0 | 0 | 31/48 → 30/48 |
| Llama 4 Scout | 14 → 17 | 0 | 0 | 15/48 → 18/48 |
| Qwen3.5 9B | 20 → 21 | 10 | 0 | 20/48 → 22/48 |
| Qwen4 35B A3B | 42 → 42 | 40 | 0 | 42/48 → 44/48 |
| Claude Sonnet 5.6 | 46 → 46 | 33 | 0 | 48/48 → 48/48 |
| Mistral 5 Flash | 45 → 46 | 0 | 0 | 47/48 → 48/48 |
| DeepSeek V4.1 Flash | 44 → 44 | 31 | 0 | 45/48 → 46/48 |
