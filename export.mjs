#!/usr/bin/env node
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { additions, models } from './eval/models.mjs';
import { plan } from './eval/protocol.mjs';
import { checkMetrics } from './eval/report.mjs';
import { checkPrediction, repeatedField } from './scoring.mjs';

function requireValid(condition) {
  if (!condition) throw Error('Invalid or incomplete collection');
}

function timestamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

function read(folder, file) {
  const path = join(folder, file);
  requireValid(lstatSync(path).isFile());
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
}

function document(folder, file) {
  const text = read(folder, file);
  const value = JSON.parse(text);
  // The plan repeats model properties in separate objects. Count keys before
  // and after parsing to detect duplicate fields inside any single object.
  const count = input => [...input.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)]
    .filter(match => match[1]).length;
  requireValid(count(text) === count(JSON.stringify(value)));
  return value;
}

function validate(folder) {
  const manifest = document(folder, 'plan.json');
  const { startedAt, mainOnly } = manifest;
  requireValid(timestamp(startedAt) && typeof mainOnly === 'boolean');
  const items = plan().filter(item => !mainOnly || item.suite === 'main');
  const chosen = manifest.models?.length === 1
    ? models.filter(m => m.key === manifest.models[0].key) : additions;
  requireValid(chosen.length && isDeepStrictEqual(manifest, {
    version: '1.1.0', startedAt, mainOnly, models: chosen,
    requestsPerModel: items.length, maxTokens: 2048, stream: false,
  }));

  const planned = chosen.length * items.length;
  const summary = document(folder, 'summary.json');
  const { finishedAt } = summary;
  requireValid(timestamp(finishedAt) && startedAt <= finishedAt);
  const lines = read(folder, 'attempts.jsonl').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  requireValid(lines.length === planned * 2);

  // Models may run concurrently. Within one model the only valid sequence is
  // start, answer, start, answer in the fixed study order.
  const lanes = new Map(chosen.map(model => [model.key, { model, step: 0 }]));
  const files = new Map();
  function add(name, row) {
    if (!files.has(name)) files.set(name, []);
    files.get(name).push(JSON.stringify(row));
  }
  let spent = 0;
  for (const line of lines) {
    const row = JSON.parse(line);
    requireValid(!repeatedField(line));
    const lane = lanes.get(row.key);
    requireValid(lane);
    const item = items[Math.floor(lane.step / 2)];
    requireValid(item && row.suite === item.suite && row.id === item.id);
    const { key, suite, id } = row;
    if (suite !== 'main') requireValid([...lanes.values()].every(l => l.step >= 100));
    if (lane.step++ % 2 === 0) {
      const { at } = row;
      requireValid(timestamp(at) && startedAt <= at && at <= finishedAt &&
        isDeepStrictEqual(row, { key, suite, id, status: 'started', at }));
      continue;
    }
    const { changes, provider, returnedModel, latencyMs, costUsd, promptTokens,
      completionTokens, reasoningTokens, cachedTokens } = row;
    const prediction = { id, changes };
    const metrics = { id, provider, returnedModel, latencyMs, costUsd, promptTokens,
      completionTokens, reasoningTokens, cachedTokens };
    requireValid(isDeepStrictEqual(row, { key, suite, status: 'accepted', changes, ...metrics }));
    requireValid(!checkPrediction(prediction) && !checkMetrics(metrics, lane.model));
    requireValid(Number.isSafeInteger(latencyMs) && costUsd !== null);
    requireValid(!/(?:bearer\s|sk-(?:or-|proj-)|gh[pousr]_|github_pat_|xai-|-----BEGIN |\b[A-Z]:[\\/]|@)/i
      .test([provider, changes[0]?.location].join(' ')));
    spent += costUsd;
    add(join(key, suite + '.jsonl'), prediction);
    add(join(key, suite + '.metrics.jsonl'), metrics);
  }
  requireValid(spent <= 5 && isDeepStrictEqual(summary, {
    completed: planned, planned, reportedUsd: Number(spent.toFixed(9)), stopped: false, finishedAt,
  }));
  return { files, chosen };
}

export function exportRun(source, destination) {
  // Validate the entire collection before creating any output. Use a fresh
  // destination so concurrent exports cannot overwrite a previous candidate.
  const { files, chosen } = validate(source);
  mkdirSync(destination, { mode: 0o700 });
  for (const model of chosen) mkdirSync(join(destination, model.key), { mode: 0o700 });
  for (const [file, lines] of files) {
    writeFileSync(join(destination, file), lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args.some(arg => !arg || arg.startsWith('-'))) {
    console.error('Usage: node export.mjs local/run-four local/candidate');
    process.exitCode = 1;
  } else {
    try {
      exportRun(...args);
      console.log('Exported predictions and metrics. Review the files before sharing.');
    } catch (error) {
      console.error(error.code === 'EEXIST' ? 'Choose a fresh output directory.'
        : 'Export failed. Check the complete collection, input files and output directory.');
      process.exitCode = 1;
    }
  }
}
