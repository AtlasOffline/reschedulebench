# What changed when we gave the extractor a checklist?

[Full results](RESULTS.md) · [Review individual cases](../docs/report.html) · [Study design](METHOD.md) · [First responses and usage](results/)

## One date, two conventions

In [hard-18](notices.jsonl#L18) the Pearlbank permit panel and the visitor office both print **08/09/2037**. The signed panel form uses day/month/year. The visitor pass uses month/day/year and can be issued weeks earlier. The meeting moves to **September 8 at 09:15 in Oyster House**.

| Grok 4.7 response | Proposed schedule | Elapsed | Cost | Completion | Of which reasoning |
| --- | --- | ---: | ---: | ---: | ---: |
| Original | `[]` | 32.201 s | $0.012790 | 1,951 | 1,947 |
| Guided | September 8, 09:15, Oyster House | 62.725 s | $0.023356 | 3,577 | 3,549 |

This was Grok's only changed verdict. Guided got the case right while using more time and reported tokens. It ran first on this even-numbered case. The answer alone cannot tell us why it differed. Both prompts were correct on all 39 cases where both reported completion counts stayed within 2,048. Excluding the other nine pairs is a diagnostic and could favor easier cases.

## Where a wrong calendar entry would matter

- **Count eligible applications.** [Hard-38](notices.jsonl#L38) requires more than 60 paid applications by 5 pm. Subtract four waivers from 64 and exactly 60 qualify. A payment at 5:02 misses the cutoff. Grok returned no replacement both times. GPT-5.4 Mini, GPT-5.4 Nano, Llama 4 Scout and Gemini 3.5 Flash Lite all proposed changes both times. A clerk could check the threshold before approving a venue transfer.
- **Cross a year boundary.** In [hard-21](notices.jsonl#L21) the new date is the second working day after December 30. The weekend and January 2 closure push it to January 4, 2040. Grok and Qwen4 35B A3B returned the correct replacement twice. GPT-5.4 Mini got it right with Original and returned January 3, 2039 with Guided. A date earlier than the anchor is a useful flag for a downstream validator when an order specifies a delay.
- **Separate a cancellation from a replacement.** In [hard-30](notices.jsonl#L30) another lease takes a canceled hearing's slot. Grok kept the calendar proposal empty with both prompts. A system should still send the cancellation to a reviewer. The benchmark scores replacements only.

## Trade-offs and failure modes

Grok got all 24 no-replacement cases right with both prompts. It matched 23 of 24 replacements with Original and all 24 with Guided. Both runs had zero wrong-detail predictions and zero invalid answers. Its Guided median was 10.592 seconds. For a clerk reviewing an overnight batch, exact scheduling may be worth the delay. A live editing tool may need a faster first pass and explicit review.

Qwen4 35B A3B scored 44/48 with Guided at a 1.360-second median for about $0.0062 total. Its net gain of two hides five fixes and three regressions. On [hard-06](notices.jsonl#L6) and [hard-23](notices.jsonl#L23), the key targets the first hearing mentioned even though two hearings move. Qwen's original responses were invalid on both. Excluding those two cases gives 42/46 with either prompt. We cannot tell if ambiguity caused the invalid outputs. The reported provider changed between prompts on 40 of its 48 pairs.

GPT-5.4 Mini reduced missed moves from 12 to four, but wrong replacements rose from four to nine and false changes rose from six to eight. The resulting gain was just one exact answer. A workflow that writes directly to a calendar should track those errors separately. The [full tables](RESULTS.md) show correct replacements, correct empty answers and wrong fields for every model. The 24/48 empty baseline is useful for detecting over-eager edits, but it misses every confirmed replacement.

## Token accounting

Grok exceeded the requested 2,048 completion tokens in 12 of 96 responses according to OpenRouter. Those requests cost $0.206488 in total, including input. This is the cost of the whole calls. We cannot isolate the charge caused by the discrepancy.

The largest count was 3649 on hard-36 (original). The provider attributed 3621 to reasoning, leaving 28 other completion tokens. The returned schedule was scored by the same rules as every other answer. The counts do not establish why the requested limit and reported usage differed.

## Collection record

OpenRouter reported $0.84790947412 across 672 calls. 12 responses were unusable. Those rows retain cost, latency and status. The raw text was discarded, so the cause of an invalid response cannot be recovered.

| Model | USD, both prompts | Reported routes, request counts |
| --- | ---: | --- |
| Grok 4.7 | $0.758302 | xAI 96 |
| GPT-5.4 Mini | $0.041681 | OpenAI 96 |
| GPT-5.4 Nano | $0.011632 | OpenAI 96 |
| Gemini 3.5 Flash Lite | $0.016322 | Google AI Studio 96 |
| Llama 4 Scout | $0.004476 | DeepInfra 96 |
| Qwen3.5 9B | $0.003608 | PrimeIntellect 86, Darkbloom 10 |
| Qwen4 35B A3B | $0.011889 | Venice 6, Darkbloom 7, NextBit 15, Modal 13, DeepInfra 9, PrimeIntellect 15, Inworld 17, Morph 4, Featherless 6, Io Net 4 |

The first group ran on December 22, 2026 from 01:32 to 01:54 UTC with no client retries. [Method and limitations](METHOD.md) · [Sanitized records](results/)
