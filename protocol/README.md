# Evaluation protocol

## Try your own extractor

Create a `local` directory in the project root and save this as `local/extract.mjs`. The example always returns an empty list. To test a parser, replace `extract` with a function that reads the two notices and returns a list of zero or one schedules. Throw on failure so incomplete data cannot count as a correct abstention.

```js
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { checkPrediction } from '../scoring.mjs';

async function extract({ before, after }) {
  return [];
}

const output = new URL('predictions.jsonl', import.meta.url);
if (existsSync(output)) throw new Error('Move local/predictions.jsonl before starting another run.');

const text = readFileSync(new URL('../notices.jsonl', import.meta.url), 'utf8');
const predictions = [];
for (const line of text.trimEnd().split(/\r?\n/)) {
  const { id, before, after } = JSON.parse(line);
  const row = { id, changes: await extract({ before, after }) };
  const error = checkPrediction(row);
  if (error) throw new Error(id + ' ' + error);
  predictions.push(JSON.stringify(row));
}

writeFileSync(output, predictions.join('\n') + '\n', { flag: 'wx' });
```

Run both commands from the project root. The starter scores 25/50. If `local/predictions.jsonl` already exists, the script stops before calling the extractor. Rename the previous file before starting another run.

```sh
node local/extract.mjs
node score.mjs --split local/predictions.jsonl
```

## Compare model runs

1. Freeze the dataset and prompt before collecting predictions. Record the revision, model ID, date, settings and provider. Keep each case independent.
2. Send [the system prompt](prompt.txt) and a user message containing only the JSON object `{"before":"…","after":"…"}` for one case. Start a fresh conversation each time. Use [this JSON schema](response-schema.json). Never send case IDs, sample predictions, answer notes or expected answers. The scorer also checks cardinality and field formats.
3. Return the response’s `changes` list from `extract`. Attach the original ID locally. Preserve the schedule exactly. An error, refusal, truncated response or malformed record cannot be turned into an empty list. Disclose failures and any repeated attempts.
4. Run the scorer with `--split` on a complete file. Report correct cases, false changes, misses and wrong details overall, for the original six and for the 44 added cases. Compare against [the empty baseline](../examples/abstain.jsonl). Anyone can read these answers, so the score is most useful for diagnosing regressions. For an independent estimate, set aside new cases before tuning the prompt.

Keep credentials, headers, account and payment details, provider logs and raw responses private. Review predictions, settings and per-request metrics for sensitive data before sharing. The [comparison record](../evaluations/README.md) includes sanitized charges, timings and token counts. Report measured results separately from synthetic examples.
