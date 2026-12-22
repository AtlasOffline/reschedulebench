// OpenRouter's public model and endpoint catalogs, 2026-12-21.
// USD per million tokens. These are route ceilings, not observed charges.
export const models = [
  ['grok', 'Grok 4.7', 'x-ai/grok-4.7', '20260916', 0, 2, 6],
  ['mini', 'GPT-5.4 Mini', 'openai/gpt-5.4-mini', '20260317', null, 0.75, 4.5],
  ['nano', 'GPT-5.4 Nano', 'openai/gpt-5.4-nano', '20260317', null, 0.20, 1.25],
  ['gemini', 'Gemini 3.5 Flash Lite', 'google/gemini-3.5-flash-lite', '20260721', 0, 0.30, 2.5],
  ['llama', 'Llama 4 Scout', 'meta-llama/llama-4-scout', '17b-16e-instruct', 0, 0.10, 0.30],
  ['qwen9', 'Qwen3.5 9B', 'qwen/qwen3.5-9b', '20260310', 0, 0.10, 0.15],
  ['qwen35', 'Qwen4 35B A3B', 'qwen/qwen4-35b-a3b', '20261203', 0, 0.06, 0.36],
  ['claude', 'Claude Sonnet 5.6', 'anthropic/claude-sonnet-5.6', '20261221', null, 2, 10],
  ['mistral', 'Mistral 5 Flash', 'mistralai/mistral-5-flash', '20261217', null, 0.105, 0.30],
  ['deepseek', 'DeepSeek V4.1 Flash', 'deepseek/deepseek-v4.1-flash-1214', '20261214', 0, 0.10, 0.50],
].map(([key, name, id, suffix, temperature, input, output]) => ({
  key, name, id, returnedIds: [id.replace(/-1214$/, '') + '-' + suffix], temperature, input, output,
}));

// Selected as a second group while the initial study was still in progress.
export const extension = models.filter(m => ['claude', 'mistral', 'deepseek'].includes(m.key));
