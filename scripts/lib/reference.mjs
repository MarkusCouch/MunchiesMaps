// Extracts a reference commit next to the working tree, for side-by-side comparisons
// (scripts/regression-compare.mjs, scripts/perf-measure.mjs).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const workDir = path.join(repoRoot, '.regression');

export const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();

/** Resolves a git ref (default: origin/main, then main) to { name, sha }; exits when missing. */
export function resolveRef(ref) {
  const candidates = ref ? [ref] : ['origin/main', 'main'];
  for (const candidate of candidates) {
    try {
      return { name: candidate, sha: git('rev-parse', '--verify', `${candidate}^{commit}`) };
    } catch (_) { /* try next */ }
  }
  console.error(`Reference not found: ${candidates.join(' / ')}. Fetch it first (git fetch origin <ref>).`);
  process.exit(2);
}

/**
 * Writes the files of commit `sha` to .regression/ref-<sha> and returns that folder. The GeoJSON
 * data is linked from the working tree (same data for both sides) unless `ownData` is set.
 */
export function exportReference(sha, { ownData = false } = {}) {
  const dir = path.join(workDir, `ref-${sha.slice(0, 12)}${ownData ? '-data' : ''}`);
  if (existsSync(path.join(dir, 'index.html'))) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const pathspec = ownData ? ['.'] : ['.', ':(exclude)resources/geojson'];
  const tar = spawnSync('git', ['archive', '--format=tar', sha, '--', ...pathspec], { cwd: repoRoot, maxBuffer: 1 << 30 });
  if (tar.status !== 0) throw new Error(`git archive failed: ${tar.stderr}`);
  const untar = spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout, maxBuffer: 1 << 30 });
  if (untar.status !== 0) throw new Error(`tar failed: ${untar.stderr}`);
  if (!ownData) {
    mkdirSync(path.join(dir, 'resources'), { recursive: true });
    symlinkSync(path.join(repoRoot, 'resources', 'geojson'), path.join(dir, 'resources', 'geojson'), 'dir');
  }
  return dir;
}

export function describeWorkingTree() {
  const head = git('rev-parse', 'HEAD');
  const dirty = git('status', '--porcelain', '--untracked-files=no') !== '';
  return `working tree at ${head.slice(0, 12)}${dirty ? ' + uncommitted changes' : ''}`;
}
