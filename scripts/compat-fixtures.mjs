// Records the fixtures of the compatibility tests (tests/e2e/compat.spec.mjs) from the version
// before the refactor, so the tests compare the current app with what users had.
//
//   node scripts/compat-fixtures.mjs            re-record the expectations (expected/)
//   node scripts/compat-fixtures.mjs --inputs   also re-record the input files (inputs/)
//   … --ref <commit>                            another old version (default: before the refactor)
//
// The input files are what the old version wrote (route backup, stored routes). They are frozen:
// re-record them only for a new format version, and keep the old files next to the new ones. The
// expectations are recorded with the GeoJSON data of the working tree, so they can be refreshed
// when a data update changes e.g. the region list (see tests/e2e/fixtures/compat/README.md).
import { spawnSync } from 'node:child_process';
import { exportReference, repoRoot, resolveRef } from './lib/reference.mjs';

const BEFORE_REFACTOR = '3ce36ecb6b68c3a66390c5108e121a70074832b3';

const args = process.argv.slice(2);
const refIndex = args.indexOf('--ref');
const ref = resolveRef(refIndex === -1 ? BEFORE_REFACTOR : args[refIndex + 1]);
const appRoot = exportReference(ref.sha);
console.log(`Recording from ${ref.name} (${ref.sha.slice(0, 12)}), served from ${appRoot}`);

function record(mode) {
  const result = spawnSync('npx', [
    'playwright', 'test', 'tests/e2e/compat.spec.mjs', '--project', 'desktop-chromium', '--retries', '0'
  ], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, E2E_APP_ROOT: appRoot, E2E_PORT: '4233', COMPAT_RECORD: mode }
  });
  if (result.status !== 0) {
    console.error(`Recording the ${mode} failed.`);
    process.exit(result.status || 1);
  }
}

if (args.includes('--inputs')) record('inputs');
record('expected');
console.log('Done. Review the changes in tests/e2e/fixtures/compat/ before committing them.');
