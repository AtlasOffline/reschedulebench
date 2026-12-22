# What changed when we gave the extractor a checklist?

[Full results](RESULTS.md) · [Review individual cases](../docs/report.html) · [Study design](METHOD.md) · [First responses and usage](results/)

## One date, two conventions

In [hard-18](notices.jsonl#L18) the Pearlbank permit panel and the visitor office both print **08/09/2037**. The signed panel form uses day/month/year. The visitor pass uses month/day/year and can be issued weeks earlier. The meeting moves to **September 8 at 09:15 in Oyster House**.

| Grok 4.7 response | Proposed schedule | Elapsed | Cost | Completion | Of which reasoning |
| --- | --- | ---: | ---: | ---: | ---: |
| Original | `[]` | 32.201 s | $0.012790 | 1,951 | 1,947 |
| Guided | September 8, 09:15, Oyster House | 62.725 s | $0.023356 | 3,577 | 3,549 |

This was Grok's only changed verdict. Guided got the case right while using more time and reported tokens. It ran first on this even-numbered case. The answer alone cannot tell us why it differed. Across models, six of ten got this case right with either prompt. Grok and Llama corrected it with Guided. Gemini and Qwen4 35B A3B moved from correct to missed.

## Where a wrong calendar entry would matter

- **Count eligible applications.** [Hard-38](notices.jsonl#L38) requires more than 60 paid applications by 5 pm. Subtract four waivers from 64 and exactly 60 qualify. A payment at 5:02 misses the cutoff. Grok returned no replacement both times. GPT-5.4 Mini, GPT-5.4 Nano, Llama 4 Scout and Gemini 3.5 Flash Lite all proposed changes both times. A clerk could check the threshold before approving a venue transfer.
- **Cross a year boundary.** In [hard-21](notices.jsonl#L21) the new date is the second working day after December 30. The weekend and January 2 closure push it to January 4, 2040. Grok and Qwen4 35B A3B returned the correct replacement twice. GPT-5.4 Mini got it right with Original and returned January 3, 2039 with Guided. A date earlier than the anchor is a useful flag for a downstream validator when an order specifies a delay.
- **Separate a cancellation from a replacement.** In [hard-30](notices.jsonl#L30) another lease takes a canceled hearing's slot. Grok kept the calendar proposal empty with both prompts. A system should still send the cancellation to a reviewer. The benchmark scores replacements only.

## Trade-offs and failure modes

**Three models scored 48/48 with Guided.** Claude Sonnet 5.6 also scored 48/48 with Original. Mistral 5 Flash and Grok each gained one case without a regression. Mistral’s Original reply on [hard-36](notices.jsonl#L36) was invalid, while Grok’s on hard-18 was a valid empty list scored as a miss. Their final scores were identical for different reasons.

Grok got all 24 no-replacement cases right with both prompts. It matched 23 of 24 replacements with Original and all 24 with Guided. Both runs had zero wrong-detail predictions and zero invalid answers. Its Guided median was 10.592 seconds. For a clerk reviewing an overnight batch, exact scheduling may be worth the delay. For an interactive first pass, compare Mistral at 1.452 seconds and Claude at 1.618 seconds. Mistral’s 48 Guided calls cost $0.005772, Claude’s $0.152956 and Grok’s $0.366872. These are observed route costs and client times for this run.

Qwen4 35B A3B scored 44/48 with Guided at a 1.360-second median for about $0.0062 total. Its net gain of two hides five fixes and three regressions. On [hard-06](notices.jsonl#L6) and [hard-23](notices.jsonl#L23), the key targets the first hearing mentioned even though two hearings move. Qwen's original responses were invalid on both. Excluding those two cases gives 42/46 with either prompt. We cannot tell if ambiguity caused the invalid outputs. The reported provider changed between prompts on 40 of its 48 pairs.

GPT-5.4 Mini reduced missed moves from 12 to four, but wrong replacements rose from four to nine and false changes rose from six to eight. The resulting gain was just one exact answer. A workflow that writes directly to a calendar should track those errors separately. The [full tables](RESULTS.md) show correct replacements, correct empty answers and wrong fields for every model. The 24/48 empty baseline is useful for detecting over-eager edits, but it misses every confirmed replacement.

## Token accounting

OpenRouter reported more than the requested 2,048 completion tokens for 12 of Grok’s 96 responses. All 12 returned usable answers. Each had just 27 or 28 completion tokens left after subtracting reported reasoning. These calls cost $0.206488 in total, including input. The charge attributable to the overage alone is unknown.

The largest count was 3,649 on hard-36 (Original). The provider attributed 3,621 to reasoning, leaving 28 other completion tokens. The returned schedule was scored by the same rules as every other answer. The counts do not establish why the requested limit and reported usage differed.

DeepSeek V4.1 Flash had two Guided replies truncated at 2,048 completion tokens, all reported as reasoning, on hard-13 and hard-36. Both count as incorrect. The same requested limit did not translate into the same observed output behavior across providers.

For a post hoc check, omit the nine IDs on which any model reported more than the requested count. Grok, Claude, Mistral and DeepSeek each scored **39/39 with each prompt** on the remaining common subset. This removes some difficult cases, including hard-18. Keep the full 48-case comparison as the primary result.

## Collection record

OpenRouter reported $1.15394642952 across 960 calls. There were 15 invalid replies and two truncations. Those rows retain cost, latency and status. The runner discarded raw replies, so we cannot diagnose the precise cause of each invalid output.

On December 22, 2026 (UTC), the initial 672 calls ran from 01:32 to 01:54 and cost $0.84790947412. The additional 288 ran from 02:19 to 02:22 and cost $0.3060369554. No client retries. Model order follows the collection plan. Provider labels changed between prompts in 33 of Claude’s 48 pairs and 31 of DeepSeek’s. [Method and limitations](METHOD.md) · [Sanitized records](results/)

| Model | USD, both prompts | Reported routes, request counts |
| --- | ---: | --- |
| Grok 4.7 | $0.758302 | xAI 96 |
| GPT-5.4 Mini | $0.041681 | OpenAI 96 |
| GPT-5.4 Nano | $0.011632 | OpenAI 96 |
| Gemini 3.5 Flash Lite | $0.016322 | Google AI Studio 96 |
| Llama 4 Scout | $0.004476 | DeepInfra 96 |
| Qwen3.5 9B | $0.003608 | PrimeIntellect 86, Darkbloom 10 |
| Qwen4 35B A3B | $0.011889 | Venice 6, Darkbloom 7, NextBit 15, Modal 13, DeepInfra 9, PrimeIntellect 15, Inworld 17, Morph 4, Featherless 6, Io Net 4 |
| Claude Sonnet 5.6 | $0.287418 | Google 30, Anthropic 30, Azure 36 |
| Mistral 5 Flash | $0.012459 | Mistral 96 |
| DeepSeek V4.1 Flash | $0.006160 | Relace 52, Morph 8, Pearl Research 1, Sail Research 7, Together 18, Wafer 2, Doubleword 3, Nex AGI 3, Inferact vLLM 2 |
