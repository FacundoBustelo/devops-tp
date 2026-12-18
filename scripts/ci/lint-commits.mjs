import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    from: { type: 'string', short: 'f' },
    to: { type: 'string', short: 't' },
    verbose: { type: 'boolean', short: 'V' },
  },
});

function fail(message) {
  console.error(message);
  process.exit(1);
}

let input;
if (values.from !== undefined || values.to !== undefined) {
  const range = values.from
    ? `${values.from}..${values.to || 'HEAD'}`
    : values.to;
  // Read raw messages before commitlint filters out empty ones.
  const history = spawnSync('git', [
    'log', '-z', '--format=%H%x00%B', '--end-of-options', range, '--',
  ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  if (history.error) fail(history.error.message);
  if (history.status !== 0) fail(history.stderr.trim() || 'Cannot read commit history');

  const fields = history.stdout.split('\0');
  for (let index = 0; index < fields.length - 1; index += 2) {
    if (!fields[index + 1].trim()) {
      fail(`Commit ${fields[index]}: commit message must not be empty or whitespace-only`);
    }
  }
} else {
  input = readFileSync(0, 'utf8');
  if (!input.trim()) fail('Commit message must not be empty or whitespace-only');
}

const result = spawnSync(process.execPath, [
  fileURLToPath(new URL('../../node_modules/@commitlint/cli/cli.js', import.meta.url)),
  '--config', fileURLToPath(new URL('../../commitlint.config.cjs', import.meta.url)),
  ...process.argv.slice(2),
], {
  input,
  stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
});
if (result.error) fail(result.error.message);
process.exit(result.status ?? 1);
