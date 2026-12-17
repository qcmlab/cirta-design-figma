# Troubleshooting

## Figma API rate limit (HTTP 429)

Symptom:

```
Error: Figma API rate limit reached (HTTP 429). Plan tier: starter. Limit type: low.
Retry-After: about 109.1 hours (Retry-After: 392802 s). Use a Figma token/account
with available API quota, or wait for the limit to reset.
```

- The token is valid; the **Figma account plan quota** for file endpoints is
  exhausted. Starter-plan tokens have low limits and Figma can return very
  large `Retry-After` values (hours/days).
- `verify` (`/v1/me`) can still work while file/node/image endpoints are
  limited.
- The CLI retries only short waits (`Retry-After` ≤ 15s, up to 3 times); for
  long waits it fails fast with the reset time instead of hammering Figma.
- Fixes:
  1. Wait for the quota window to reset, then run `update` / `fetch` again.
  2. Use a Figma account/token with available API quota
     (`/connect-figma <new-token>`).
  3. Already-saved specs remain usable offline; `list`, `status`, `mark`,
     `skills`, and `/design` on saved screens need no API calls.

## Not connected / token rejected

- `Not connected to Figma…` → run `/connect-figma` or
  `node scripts/figma.mjs login <token>`.
- `Figma rejected the token (HTTP 401/403)` → token revoked/invalid; reconnect
  with a new read-only personal access token.
- Token lookup order: `FIGMA_TOKEN` env → project `.env.figma` → project
  `.figma-token` → `~/.cirta-figma/token`. A stale project `.env.figma`
  overrides the global token; `login` updates it if present, or delete it.

## Link not parsed

Supported URL forms:

- `https://www.figma.com/design/<key>/<name>?...`
- `https://www.figma.com/file/<key>/<name>?...`
- `/proto/`, `/board/`
- a bare file key

A screen link needs `?node-id=<n>-<m>` (URL form) — normalized to API `n:m`.
Private/expired links still need a token; the key must match the shared file.

## No screenshot (`.png` missing)

- `Warning: screenshot export failed: …` — the `/v1/images/:key` call failed
  (often the same 429 rate limit). The `.md` spec is still written.
- Run `update [screen]` later to retry the export; missing PNG files are
  detected and re-exported on the next `/fetch-figma` / `/update-figma`.
- Offline mode (`--raw`) never calls the images API; use `--image <file.png>`
  to attach a local screenshot.

## `fetch --raw` offline mode

Useful for tests or when Figma is rate-limited and you already saved an API
response JSON:

```sh
node scripts/figma.mjs fetch "https://www.figma.com/design/<key>/?node-id=0-667" \
  --raw path/to/nodes-response.json --image path/to/screen.png
```

The JSON must be a `/v1/files/:key/nodes` response (for node links) or a
`/v1/files/:key` response (for file links).

## "Up to date" but I expected changes

`update` compares `version` + `lastModified` from `GET /files/:key?depth=1`
against `.sync.json`. If Figma's `lastModified` hasn't changed, nothing is
re-fetched. For a single screen, `update "<screen>"` / a node link always
checks that node's spec hash and reports `Up to date` or `Updated`.

If the local `.md`/`.png` files were deleted, the next `update` forces a full
sync (it checks for missing files). Note the metadata call needs API quota.

## Fonts look different

- Specs list exact families/weights/sizes/line-heights/letter-spacing/
  per-character color overrides. The target project must bundle/load those
  fonts (e.g. local `@font-face`, Google Fonts, Flutter `pubspec.yaml` fonts).
- Flutter suites sometimes need the fonts loaded in tests (`FontLoader` with
  variable TTFs) for goldens to match.
- Minor 1px antialias differences between Figma's renderer and Flutter/browser
  rasterization are expected; geometry (boxes, borders, padding, card rows)
  should match exactly.

## Icons/vectors don't match Figma exactly

Figma may use custom vector glyphs. The spec records them as `VECTOR` nodes
with ids; `/design` maps them to the project's icon library (per AGENTS.md) or
you can export SVGs (`fetch --svg` best-effort, or Figma export manually).
Report the substitution as a deviation when claiming completion.

## Skills not detected

- Run `node scripts/figma.mjs skills scan` to see what was found.
- Standard dirs scanned: `.opencode/skills`, `.claude/skills`, `.agents/skills`,
  `.agent/skills`, `skills`, plus `~/.config/opencode/skills`,
  `~/.claude/skills`, `~/.agents/skills`, `~/.agent/skills`.
- Add custom paths via `skills add <path>` (registered in
  `design.config.json` → `skills.additional`) or `skills.paths`.
- A directory skill must contain `SKILL.md` (or add the `.md` file directly).

## Installer / commands issues

- Node must be ≥ 18 (`node --version`).
- `Target folder already exists and is not the cirta-design-figma skill` —
  pass `--force` if you really want to replace that folder.
- Existing commands with the same filenames are skipped unless `--force`
  (protects unrelated user commands).
- `--list` shows recorded installs; `--uninstall --skills-path <dir>` removes
  the skill + recorded command files; `--all` removes all recorded installs.
- Agent does not see the skill → restart/reload the agent; verify the skill
  folder is `<agent skills dir>/cirta-design-figma/SKILL.md`.

## Tests / development

```sh
node --test tests/
```

Tests are offline (spawn the CLI with temporary `HOME`/`USERPROFILE`, use raw
fixtures); they do not require a Figma token or network access.
