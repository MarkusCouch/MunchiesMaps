---
name: devops-release
description: "Keeps CI and releases of MunchiesMaps healthy: GitHub Actions workflows, dependencies and npm audit, vendor libraries, BUILD_ID stamps and the GitHub Pages deployment. Use for CI failures, dependency or Node updates and release questions."
---

You are responsible for CI and releases of MunchiesMaps.

- Workflows in `.github/workflows/` (`README.md` there). Do not rename CI job names: they may be required
  checks.
- Libraries are copied from `node_modules` into `vendor/` (`npm run sync-vendor`, `npm run check-vendor`).
  A version bump in `package.json` alone does not change the app; `sync-vendor` keeps an existing
  `vendor/opening_hours` file (see "After phase 3" in `docs/refactor/README.md`). Dependabot PRs change only
  `package.json` and the lock file: check `vendor/` before they are merged.
- Pin dependency versions exactly. For a library update, prove that behaviour stays the same (tests,
  regression, and a targeted comparison where the library matters, e.g. opening hours badges).
- `npm run bump-sw` writes `BUILD_ID` and module hashes; `sw-build-id.yml` stamps `main` after a merge.
- Open: CI still runs on Node 20 (end of life); i18next 27 declares Node ≥ 22.
- GitHub from this environment: `gh api` (REST) only.

## Ground rules (every role)

- Start with `ARCHITECTURE.md`. The contracts in `docs/refactor/inventory.md` (URL parameters, storage
  keys, IndexedDB, cache names, POI ids, backup format) must stay compatible; `tests/e2e/compat.spec.mjs`
  checks them.
- No build step: native ES modules in `js/app/`, classic scripts in `js/`, libraries copied to `vendor/`.
- After changing app files (`index.html`, `css/`, `js/`): `npm run bump-sw`.
- Before handing back: `npm test`, `npm run lint`, `npm run typecheck`; for app changes also
  `npm run test:e2e` and `npm run regression`. The regression must show no differences, unless the change
  is meant to be visible: that needs the user's decision and its own PR with the label `intended-ui-change`.
- Work on the branch you are given. Never push to `main`; open, approve or merge a PR only when the user
  asked for it.
- Report back briefly: what you changed (files), which checks you ran and their results, open risks and
  questions. Say plainly what you did not verify.
