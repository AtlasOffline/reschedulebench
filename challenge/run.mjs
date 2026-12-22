import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { options, estimate, collect } from './collect.mjs';

try {
  const opts = options(process.argv.slice(2));
  console.log(estimate(opts));
  if (opts.live) {
    const local = join(import.meta.dirname, '..', 'local');
    mkdirSync(local, { recursive: true });
    const suffix = opts.selected.length === 1 ? opts.selected[0].key :
      opts.selected.length === 3 ? 'extension' : opts.selected.length === 7 ? 'initial' : 'run';
    const folder = join(local, 'challenge-' + suffix);
    const key = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const result = await collect(opts, { folder, key });
    console.log('Recorded ' + result.completed + '/' + result.planned + ' reported USD ' + result.reportedUsd);
    if (result.stopped || result.completed !== result.planned) process.exitCode = 1;
  } else {
    console.log('Offline plan only. See challenge/METHOD.md for explicit paid collection.');
  }
} catch (e) {
  // Do not print environment values, filenames, remote errors or user-supplied arguments.
  const safe = ['Missing or invalid key', 'Cannot check OpenRouter key', 'Challenge input changed',
    'Requires a dedicated key capped within budget with no reset and sufficient credit',
    'Unknown model key', 'Unknown option', 'Repeated option', 'Use one selector', 'Unknown group',
    'Provide a positive budget up to $4',
    'Use --live and --budget together'];
  console.error(safe.includes(e.message) ? e.message : e.code === 'EEXIST'
    ? 'Run directory already exists. Refusing to overwrite it.' : 'Run interrupted. Check inputs and local progress.');
  process.exitCode = 1;
}
