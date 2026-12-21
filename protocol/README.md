# Evaluation protocol

1. Freeze the dataset and prompt before collecting predictions. Record the revision, model ID, date, settings and provider. Keep each case independent.
2. Send [the system prompt](prompt.txt) and a user message containing only the JSON object `{"before":"…","after":"…"}` for one case. Start a fresh conversation each time. Use [this JSON schema](response-schema.json). Never send case IDs, sample predictions, answer notes or expected answers. The scorer also checks cardinality and field formats.
3. Attach the original ID locally. Preserve the returned schedule exactly. An error, refusal, truncated response or malformed record cannot be turned into an empty list. Disclose failures and any repeated attempts. Score a complete file with `node score.mjs local/predictions.jsonl`.
4. Report correct cases, false changes, misses and wrong details across all 50 cases. Also report the original six and the 44 added cases separately. Compare against [the empty baseline](../examples/abstain.jsonl). The answers are public, so treat this as a diagnostic exercise rather than a blind test.

Keep credentials, headers, provider logs, billing information and raw responses private. Only share inspected, sanitized predictions and settings. Report actual model results separately from the three synthetic examples.
