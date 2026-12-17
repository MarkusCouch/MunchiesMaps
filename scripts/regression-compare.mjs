// Differential regression check: renders a reference commit and the working tree with the same
// data in the same browser and compares screenshots, DOM outlines and state snapshots.
//
// Usage:
//   npm run regression                                   # reference = origin/main (or main)
//   npm run regression -- --ref <git-ref>                # any commit, branch or tag
//   npm run regression -- --grep drawer                  # only scenarios matching a pattern
//   npm run regression -- --ref-data                     # reference keeps its own GeoJSON data
//
// Baselines are generated on the fly into .regression/ (git-ignored) and never committed, so fonts,
// browser version and data updates cannot make them stale. Report: .regression/report/index.html
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { repoRoot, workDir, resolveRef, exportReference, describeWorkingTree } from './lib/reference.mjs';

const config = path.join(repoRoot, 'tests', 'regression', 'playwright.config.mjs');

function parseArgs(argv) {
  const args = { ref: null, grep: null, refData: false, workers: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--ref') args.ref = argv[++i];
    else if (a === '--grep') args.grep = argv[++i];
    else if (a === '--ref-data') args.refData = true;
    else if (a === '--workers') args.workers = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('node scripts/regression-compare.mjs [--ref <git-ref>] [--grep <pattern>] [--ref-data] [--workers <n>]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return args;
}

function runSuite({ appRoot, update, grep, workers }) {
  const args = ['playwright', 'test', '-c', config, `--update-snapshots=${update ? 'all' : 'none'}`];
  if (grep) args.push('--grep', grep);
  const env = {
    ...process.env,
    REGRESSION_APP_ROOT: appRoot,
    REGRESSION_SNAPSHOT_DIR: path.join(workDir, 'baseline'),
    ...(workers ? { REGRESSION_WORKERS: String(workers) } : {})
  };
  const result = spawnSync('npx', args, { cwd: repoRoot, env, stdio: 'inherit' });
  return result.status ?? 1;
}

const args = parseArgs(process.argv.slice(2));
const ref = resolveRef(args.ref);
console.log(`Reference: ${ref.name} (${ref.sha.slice(0, 12)})`);
console.log(`Candidate: ${describeWorkingTree()}`);

const refDir = exportReference(ref.sha, { ownData: args.refData });
rmSync(path.join(workDir, 'baseline'), { recursive: true, force: true });

console.log('\n=== 1/2 Recording baseline from the reference ===');
const baselineStatus = runSuite({ appRoot: refDir, update: true, grep: args.grep, workers: args.workers });
if (baselineStatus !== 0) {
  console.error('\nThe reference itself failed some scenarios (see above). Those scenarios cannot be compared.');
}

console.log('\n=== 2/2 Comparing the working tree against the baseline ===');
const status = runSuite({ appRoot: repoRoot, update: false, grep: args.grep, workers: args.workers });
console.log(status === 0
  ? '\nNo differences: screenshots, DOM and state are identical to the reference.'
  : `\nDifferences found. Open ${path.relative(repoRoot, path.join(workDir, 'report', 'index.html'))} for diffs.`);
process.exit(status === 0 && baselineStatus === 0 ? 0 : 1);
