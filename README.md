# Waterfall planner

Static waterfall/Gantt planner: groups, tasks, finish-to-start dependencies, critical path. Native ES modules, no build step, no runtime dependencies. Target: latest Safari on macOS and iOS.

## Run locally

```sh
npm run serve
```

Open http://localhost:4173. This server (`tools/serve.py`) also saves your edits straight into `projects/*.json`; on any other static host edits stay in the browser as drafts.

```sh
npm test
npm run lint
```

`npm run lint` runs ESLint 10 through `npx`; nothing is installed into the repository.

## Project files

Repository charts live in `projects/` and are listed in `projects/index.json`.

1. Open the chart and edit it in the browser. Edits are saved as a draft in this browser.
2. More → Export. The download keeps the repository file name.
3. Replace `projects/<file>.json` with the exported file.
4. Commit and push.

To add a project, put the exported `<file>.json` in `projects/` and add its name to `projects/index.json`:

```json
{ "format": "waterfall-catalog", "version": 1, "projects": ["<file>.json"] }
```

File names use lowercase letters, digits and hyphens.

## Deploy

`.github/workflows/pages.yml` runs tests and lint, then deploys the repository root to GitHub Pages on every push to `main`. In repository settings, set Pages → Source to GitHub Actions.

See `docs/ARCHITECTURE.md` for the module layout and data format.
