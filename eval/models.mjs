// OpenRouter text prices in USD per million tokens, checked 2026-12-21.
// These are planning inputs. The comparison uses only reported API charges.
export const models = [
  ['claude', 'Claude Sonnet 5.6', 'anthropic/claude-sonnet-5.6', '20261221', null, 2, 10],
  ['gemini', 'Gemini 4 Hydrogen', 'google/gemini-4-hydrogen', '20261112', 0, 1.5, 7.5],
  ['gpt', 'GPT-6.2 Sol', 'openai/gpt-6.2-sol', '20261117', null, 2, 10],
  ['grok', 'Grok 4.7', 'x-ai/grok-4.7', '20260916', 0, 2, 6],
  ['qwen', 'Qwen4 Max', 'qwen/qwen4-max', '20261115', 0, 1.425, 4.275],
].map(([key, name, id, revision, temperature, input, output]) => ({
  key, name, id, temperature, input, output, returnedIds: [id + '-' + revision],
}));

export const additions = models.filter(model => model.key !== 'grok');
