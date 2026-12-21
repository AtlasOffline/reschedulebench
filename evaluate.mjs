#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { collect, estimate, settings } from './eval/collect.mjs';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log('node evaluate.mjs [--model claude|gemini|gpt|grok|qwen] [--main-only] [--live --budget 5]');
  console.log('No requests unless both live flags are set. Use a capped OPENROUTER_API_KEY.');
} else {
  let opts;
  try { opts = settings(args); }
  catch { console.error('Invalid arguments. See node evaluate.mjs --help.'); process.exit(1); }
  console.log(estimate(opts));
  if (opts.live) {
    const key = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const base = join(import.meta.dirname, 'local');
    const folder = join(base, 'run-' + (opts.chosen.length === 1 ? opts.chosen[0].key : 'four') +
      (opts.mainOnly ? '-main' : ''));
    try {
      mkdirSync(base, { recursive: true, mode: 0o700 });
      const s = await collect(opts, { folder, key });
      const billing = s.completed === s.planned && !s.stopped ? 'reported USD ' : 'known subtotal USD ';
      console.log('Completed ' + s.completed + '/' + s.planned + ' · ' + billing + s.reportedUsd);
      if (s.stopped || s.completed !== s.planned) process.exitCode = 1;
    } catch (error) {
      if (error.code === 'EEXIST') console.error('Run already exists. No automatic rerun.');
      else if (error.message?.startsWith('Use a dedicated')) console.error('Check key lifetime cap and remaining credit.');
      else console.error('Cannot collect. Check credentials, connection and local output directory.');
      process.exitCode = 1;
    }
  }
}
