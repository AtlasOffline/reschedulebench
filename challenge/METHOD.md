# Municipal challenge · Protocol and reproduction

[Data card](README.md) · [Original](../protocol/prompt.txt) · [Guided](guided.txt) · [Response schema](../protocol/response-schema.json) · [Source and price ceilings](models.mjs)

## What counts as a change?

The extractor receives two fictional notices. A confirmed replacement must identify the same meeting and provide the exact date, local start time and venue. Preserve the fields that still apply. Return `{"changes":[]}` when there is no complete, unambiguous replacement. A canceled hearing may need a separate cancellation workflow.

Half the cases test restraint. An extractor that always returns an empty list gets 24 of 48 right. Each of six categories has four confirmed replacements and four correct empty answers.

## Paired design

The notices, answer key, prompts, route limits and order were frozen before measurement. The 48 cases are new. They share no scored rows with the [v1.1 comparison](../evaluations/README.md).

- Send only `before` and `after` as a JSON object. IDs, labels and notes stay local. Start a fresh conversation for every call. Keep the first answer, even when it fails.
- **Original** is the v1.1 main prompt. **Guided** adds the earlier virtual-venue clarification and a checklist for identifying the target, applying binding revisions, testing conditions and resolving relative dates. This compares two complete prompts. It cannot isolate the effects of individual edits.
- Evaluate both prompts per case. Odd IDs start with Original, even IDs with Guided. Each category is balanced by order and expected decision. There is at most one request in flight per model. Each model has 96 planned calls.
- Request the same strict schema, `max_tokens: 2048`, no streaming and temperature zero where supported. Omit temperature on GPT-5.4 Mini, GPT-5.4 Nano, Claude Sonnet 5.6 and Mistral 5 Flash. Leave reasoning at each provider’s default. Require parameter support, deny data collection and enforce maximum prompt, completion and request prices. No client retries or model substitution.
- **Exact accuracy** counts the 48 whole answers per model and prompt. A false change proposes an unnecessary replacement. A miss omits a required one. Wrong details count once even when more than one field differs. A refusal, malformed prediction or truncation earns zero and appears under invalid. An explicit empty list can be correct. Missing calls are never imputed.
- **Paired changes** count the same ID going from incorrect to correct or the reverse. Inspect both directions. Two prompts do not double the sample size. Each setting gets one observation, so differences can reflect sampling or routing variation.
- **Latency** is the median of 48 client elapsed times from dispatch through response JSON parsing, including transit and provider queues. **Cost** sums OpenRouter’s reported `usage.cost` for the same 48 calls, including unusable replies. The evidence stores the returned model ID, provider label and available input, output, cached and reasoning token counts. Do not add reasoning to the completion count.

The initial roster combined a fresh Grok 4.7 run with six lower-cost alternatives (672 calls). After seeing some initial results, we selected Claude Sonnet 5.6 as a similarly priced peer and Mistral 5 Flash and DeepSeek V4.1 Flash as two additional lower-cost families. We ran these three models after the initial group finished (288 additional calls). All ten models use the same frozen tasks, order, two prompts and scorer. None of the first group was replaced.

These public examples diagnose specific errors. Models differ in price, size and reasoning behavior. Provider labels can also differ between prompts on the same case. A label is not a guarantee of identical hardware. See the [OpenRouter token guide](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) for how reported output and reasoning tokens relate. Treat the 2,048 setting as a request and inspect returned usage independently. We retain the provider’s reported counts as received.

**Target selection.** In [hard-06](notices.jsonl#L6) and [hard-23](notices.jsonl#L23) two hearings exchange details. The first subject of the original notice is the target in the key. The prompt asks for one meeting without an explicit tie-break rule. These cases can conflate target selection with arithmetic. We retain them and show a separate check without them.

## Replay offline

Use Node.js 24 from the repository root. No installation or account is needed.

```sh
node challenge.mjs
node challenge.mjs --json
node challenge.mjs --html
node challenge.mjs --score challenge/expected.jsonl
node --test
```

The last scoring example is an answer-key self-check. To evaluate your own extractor, adapt the [starter](../protocol/README.md) to read `challenge/notices.jsonl`. Return one JSONL row per ID using the same format. Run `node challenge.mjs --score local/predictions.jsonl`. Missing, extra, duplicate or malformed records fail validation. A valid file can score zero.

## Optional paid collection

```sh
node challenge/run.mjs
node challenge/run.mjs --model grok
```

Both commands plan offline. The estimate uses 1,700 input and 400 output tokens per call at the recorded [endpoint ceilings](models.mjs). At those assumptions the full ten-model plan is about $1.93. Actual prices and reasoning lengths can vary. Check the [model catalog](https://openrouter.ai/api/v1/models) and [route controls](https://openrouter.ai/docs/guides/routing/provider-selection) before authorizing a paid run.

1. Use a clean checkout. Make a dedicated [OpenRouter key](https://openrouter.ai/settings/keys) with a lifetime credit cap no higher than your approved budget, at most $4, and no reset. Dedicate it to this comparison only. Keep the key out of chat, files, command arguments, logs and CI.
2. Inject `OPENROUTER_API_KEY` for that process using a local secret manager or masked input. The following PowerShell 7 example **makes paid requests**. Replace the live command with `node challenge/run.mjs --model grok --live --budget 4` to collect only Grok.
3. Revoke the temporary key afterward, including after an interruption. Check the account for any charge that did not reach the client.

```powershell
$env:OPENROUTER_API_KEY = Read-Host 'Dedicated capped OpenRouter key' -MaskInput
try {
  node challenge/run.mjs --live --budget 4
} finally {
  Remove-Item Env:OPENROUTER_API_KEY -ErrorAction SilentlyContinue
}
```

The CLI verifies the [provider-side limit](https://openrouter.ai/docs/api/reference/limits) before sending a notice. It stops dispatch at the lesser of available key credit, the CLI budget and $3.80, reserving $0.08 per in-flight request within that ceiling. Charges round upward to microdollars for budget checks. The local reserve guards against concurrent requests. The key cap remains essential. For the second group in this study we also subtracted the first group’s reported cost from the local ceiling before starting.

Alternatively, choose `--group initial` or `--group extension` instead of the full plan. The corresponding folders are `local/challenge-initial/` and `local/challenge-extension/`. If reproducing both groups, use the same dedicated lifetime-limited key sequentially, verifying remaining credit between groups. A complete ten-model run already includes both groups.

A missing charge, unexpected route, interrupted request or logging failure stops new requests. Calls already in flight can finish. If the first request returns HTTP 404, that route is marked unavailable and other models may continue. No partial row is ranked. The process returns a nonzero status for any incomplete plan.

## Review before sharing

The runner refuses to replace an existing run directory. A full collection writes to `local/challenge-run/`. A single model uses `local/challenge-<key>/`. Keep the plan, progress log and summary private. The `complete/` subdirectory contains one file per fully measured model. Recompute the scores before copying any evidence.

```sh
node challenge.mjs --from local/challenge-run/complete
node challenge.mjs --from local/challenge-run/complete --html
```

Each file has 96 rows keyed by `id` and `prompt`. An accepted answer includes `changes`. An unusable answer has `changes: null` and an explicit status. Inspect free text, especially locations and route names. Check totals against the private summary. Exclude all headers, raw replies, request identifiers and reasoning text. Never publish the run directory.
