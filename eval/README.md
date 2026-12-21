# Reproducing a run

Use Node.js 24 in the repository root. All scoring, tests, report generation and planning work offline. Only the explicit live command below uses OpenRouter.

## 1. Inspect the plan offline

```sh
node evaluate.mjs
node evaluate.mjs --model gemini --main-only
```

The default plan covers four models with 50 main cases and 18 virtual cases per prompt. Grok uses archived results. Select one model with `--model claude`, `gemini`, `gpt`, `grok` or `qwen`. Add `--main-only` for the 50-case study. The estimator assumes 1,700 input and 400 output tokens per call. It uses the [recorded prices](models.mjs) from 21 December 2026. Reasoning, caching and routing can change actual charges considerably.

Compare prices, supported parameters and model IDs with [OpenRouter's model catalog](https://openrouter.ai/api/v1/models) before spending money. The script uses a [maximum provider price](https://openrouter.ai/docs/guides/routing/provider-selection) per model and rejects unexpected model IDs and malformed answers. It never chooses a substitute model or edits a prompt to get a valid answer.

## 2. Optional paid collection

Confirm the estimate and spending limit first. Create a dedicated [OpenRouter key](https://openrouter.ai/settings/keys) with a lifetime cap at or below the chosen dollar budget and no reset. Inject it into the child process as `OPENROUTER_API_KEY` with a local secret manager or a masked prompt. Keep it out of command arguments, files, transcripts and CI. For example, with PowerShell 7 the following block prompts locally and makes paid requests.

```powershell
$env:OPENROUTER_API_KEY = Read-Host 'Dedicated OpenRouter key' -MaskInput
try {
  node evaluate.mjs --live --budget 5
} finally {
  Remove-Item Env:OPENROUTER_API_KEY -ErrorAction SilentlyContinue
}
```

With an injected key, the cross-platform command is `node evaluate.mjs --live --budget 5`. Run it once. Include the same selection flags used for planning. Revoke the key when finished.

The runner verifies the [key limit](https://openrouter.ai/docs/api-reference/limits) and checks for $0.08 of available credit per concurrent request before starting. That means at least $0.32 for the default four models or $0.08 for a single model. This reserve does not predict or cap the cost of a call. Keep the provider-side limit in place. The CLI permits up to $5 per collection. Account for earlier spending before a new run.

- A successful default run writes to `local/run-four/`. Single-model runs use `local/run-<key>/`. Main-only runs append `-main` to the directory name. The runner refuses existing directories. Use a clean checkout for an independent repeat.
- Each model receives one request at a time in [fixed order](protocol.mjs). A rejected response, missing cost, connection or logging failure, or insufficient credit stops new requests for every model. Already dispatched calls can still incur charges. The client never retries. Exit 1 means the collection needs review. Any subtotal on a failed run covers only charges received.
- Only the public prompt, notice pair, schema and model settings go into the completion body. The runner keeps a local plan, attempt records and summary. It discards raw responses, reasoning text, request identifiers and headers. The logs remain private. Inspect your OpenRouter account if a request is interrupted.

## 3. Validate and replay offline

```sh
node export.mjs local/run-four local/candidate
node compare.mjs --from local/candidate
node compare.mjs --from local/candidate --html
node compare.mjs --from local/candidate --json
```

Export checks the manifest, every start and accepted answer, case order, metric fields and charges. It requires a new destination and a complete collection. It writes just predictions and per-request metrics. Review all fields, especially location and provider strings, before sharing. Never add `local/` to Git.

The comparison displays the selected folder alongside historic Grok data. If that folder supplies a Grok rerun, the report labels it separately and never fills missing suites with old data. Uncollected rows remain pending. Default `node compare.mjs` always uses the [saved studies](../evaluations/README.md). The HTML command regenerates `local/report.html`. Copy the standalone file elsewhere to keep a snapshot.

For direct inspection, run `node score.mjs --split local/candidate/gpt/main.jsonl` or `node follow-up/compare.mjs local/candidate/gpt/original.jsonl local/candidate/gpt/clarified.jsonl`. Substitute the relevant model key.
