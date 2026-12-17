# Cirta Design — Figma Framework

A reusable, agent-agnostic **Figma → design spec → pixel-perfect UI** workflow for any project (Flutter, React, Next.js, Vue, Angular, React Native, plain web, …).

The core is a zero-dependency Node.js CLI that converts Figma REST API responses into compact Markdown specs + PNG screenshots per screen. Coding agents (OpenCode, Claude Code, Antigravity, or any agent that can run shell commands and read files) then implement UIs from those specs **without ever reading raw Figma JSON** (which is 10–50× larger in tokens).

```
/connect-figma  →  /fetch-figma <link>  →  /setup-figma  →  /design <screen>
   login only        MD spec + PNG           project config    implement + verify
```

---

## Features

- **Login-only connect** — verifies and stores a read-only Figma token, downloads nothing.
- **Link-scoped fetch** — a file link downloads the whole file; a link with `?node-id=…` downloads **only that screen**.
- **Compact Markdown specs** — every node's size/position, auto-layout padding/gaps, fills, strokes, radii, effects, typography (family/weight/size/line-height/letter-spacing, per-character overrides), plus design-token tables (colors, typography, radii, effects).
- **Clean PNG screenshots** — exported via Figma's image API (no browser chrome).
- **Sync manifest** — stable spec hashes (`specHash`), implementation marks (`implementedHash`), remote version/last-modified checks so `/update-figma` reports “Up to date” with zero downloads when nothing changed.
- **Skills-aware** — auto-discovers project/global skills relevant to UI/design/stack and lets the developer add more by **path** or **pasted text**; `/design` applies them automatically without asking.
- **Portable skill package** — one self-contained folder installed into the developer's skills path; slash-command wrappers optional.
- **Stack-agnostic config** — `design.config.json` drives unit conversion (`screenutil` / `rem` / `px`) and verification commands.
- **Resilient API handling** — automatic short retries; clear rate-limit messages with plan tier & Retry-After; offline `--raw` mode for tests/regeneration.
- **Works everywhere** — Node ≥ 18, no dependencies, Windows/macOS/Linux.

---

## Requirements

- **Node.js ≥ 18** (uses built-in `fetch`; Node 24 recommended). No other runtime or npm dependencies.
- A **Figma personal access token** (read-only) for live fetches.
- An AI coding agent that can load skills/commands and run shell commands (OpenCode, Claude Code, Antigravity, …).

---

## Installation

Clone this repository (or use your team's copy), then run the installer.

### Interactive

```sh
node scripts/install.mjs
```

The installer detects common locations and asks where to install:

```
1. ~/.config/opencode/skills   — OpenCode (global)
2. ~/.claude/skills            — Claude Code (global)
3. ./.opencode/skills          — OpenCode (this project)
4. ./.claude/skills            — Claude Code (this project)
Or paste any custom skills path.
```

### Non-interactive / explicit path

```sh
# OpenCode (global)
node scripts/install.mjs --skills-path ~/.config/opencode/skills

# Claude Code (global)
node scripts/install.mjs --skills-path ~/.claude/skills

# Project-local (committed with the repo, shared with the team)
node scripts/install.mjs --skills-path .opencode/skills

# Custom commands directory / no commands
node scripts/install.mjs --skills-path <dir> --commands-path <dir>
node scripts/install.mjs --skills-path <dir> --no-commands
```

Wrappers are available too:

```powershell
.\scripts\install.ps1 --skills-path "$HOME\.config\opencode\skills"
```
```sh
sh scripts/install.sh --skills-path ~/.config/opencode/skills
```

What the installer does:

1. Copies the portable skill (`SKILL.md`, `scripts/figma.mjs`, `commands/`, `templates/`, `docs/`, `README.md`, `LICENSE`) to `<skills-path>/cirta-design-figma/`.
2. Copies slash-command wrappers to `<skills-path>/../commands/` (or `--commands-path`), skipping pre-existing different files unless `--force`.
3. Records the install in `~/.cirta-figma/config.json`.

Other installer options:

```sh
node scripts/install.mjs --list                 # show recorded installs
node scripts/install.mjs --update --force       # re-copy latest skill + commands
node scripts/install.mjs --uninstall --skills-path <dir>   # or --all
```

Optional global command: `npm link` in this repo exposes the `cirta-design-figma` CLI on your PATH (same as `node scripts/figma.mjs`).

---

## Quick start (any project)

```
/connect-figma                  → paste token → "Connected to Figma as ..."
/fetch-figma <figma-link>       → file link = whole file, ?node-id=… = one screen
/setup-figma                    → optional: writes design.config.json + .gitignore
/design <screen>                → implement pixel-for-pixel + verify + mark
```

Natural-language prompts work too (the `cirta-design-figma` skill description triggers on Figma/design intents), e.g. “connect to Figma”, “fetch this Figma screen”, “design the settings screen”.

---

## Commands

| Command | Purpose |
| --- | --- |
| `/connect-figma` | Login only. Verifies token via `/v1/me` and stores it. Downloads nothing. |
| `/fetch-figma [link]` | Download by link: file link → whole file (INDEX + all screens); node link (`?node-id=…`) → only that screen. |
| `/setup-figma` | Detect stack, create `design.config.json`, update `.gitignore`, show discovered skills. |
| `/design [screen]` | Ask/pick screen → read only its `.md` + `.png` → apply project skills → implement → verify → `mark`. |
| `/update-figma [link\|screen]` | Refresh specs from Figma (checks metadata first; prints “Up to date” when nothing changed). |
| `/update-design [screen]` | Apply updated spec deltas to already-implemented code + re-verify + mark. |
| `/skills` | Scan and show project/global/registered skills; offer to add more by path or pasted text. |
| `/add-skill [path]` | Register a skill by path (folder with `SKILL.md` or `.md`) or pasted text. |
| `/signout-figma` | Remove stored token(s); keep design docs. |

Detailed behavior: [`docs/COMMANDS.md`](docs/COMMANDS.md).

---

## How it works

```
Figma REST API
   │  /v1/me, /v1/files/:key, /v1/files/:key/nodes, /v1/images/:key
   ▼
scripts/figma.mjs  (Node, zero deps)
   │  • link parsing (file vs node, URL node-id 0-667 → API 0:667)
   │  • JSON → distilled Markdown spec + design tokens
   │  • JSON → layout tree (absolute px positions, auto-layout, text styles, overrides)
   │  • PNG export + sync manifest (stable hashes) + raw cache
   ▼
design/figma/<fileKey>/
   ├── INDEX.md
   ├── .sync.json
   ├── .cache/                 (gitignored, never read by agents)
   └── screens/
       ├── <slug>.md           (distilled spec)
       └── <slug>.png          (clean screenshot)
   ▼
Agent (/design)
   │  reads ONLY the chosen .md + .png
   │  reads AGENTS.md + design.config.json + relevant/registered skills
   │  implements → verify (config commands + screenshot comparison) → mark
   ▼
App code
```

**Token efficiency:** a typical 63-node screen is ~58 KB raw JSON (~15–20k tokens) vs a 2–8 KB distilled `.md` (~1–2k tokens). A multi-screen file's raw JSON is 0.5–2 MB+; agents never load it.

---

## Generated files

| Path | Description |
| --- | --- |
| `design/figma/<fileKey>/INDEX.md` | Table of screens: node id, size, spec/png paths, implementation status. |
| `design/figma/<fileKey>/screens/<slug>.md` | Distilled spec: design tokens + layout tree. Deterministic (no timestamps). |
| `design/figma/<fileKey>/screens/<slug>.png` | Clean frame export from Figma. |
| `design/figma/<fileKey>/.sync.json` | Remote version/lastModified, per-screen `specHash`, `implementedHash`, timestamps. |
| `design/figma/<fileKey>/.cache/` | Raw API responses (gitignored). |
| `design/figma/skills/<slug>.md` | Pasted-text skills saved in the repo. |
| `design.config.json` | Per-project stack/design size/unit strategy/verify commands/skills. |
| `.env.figma`, `.figma-token` | Optional project token override (gitignored). |
| `~/.cirta-figma/token` | Per-user Figma token (shared across projects). |
| `~/.cirta-figma/config.json` | Installer records (installed skill/command paths). |

---

## Project configuration (`design.config.json`)

Generated by `init` / `/setup-figma`:

```json
{
  "stack": "flutter",
  "designSize": { "width": 390, "height": 884 },
  "outputDir": "design/figma",
  "unitStrategy": "screenutil",
  "rules": "AGENTS.md",
  "verify": {
    "analyze": ["flutter", "analyze"],
    "test": ["flutter", "test"]
  },
  "skills": {
    "autoDiscover": true,
    "paths": [],
    "additional": [
      { "name": "brand-guidelines", "path": ".claude/skills/brand/SKILL.md" },
      { "name": "optium-ui", "path": "design/figma/skills/optium-ui.md", "inline": true }
    ]
  }
}
```

Stack presets auto-detected by `init`:

| Stack | Detect | `unitStrategy` | `verify` defaults |
| --- | --- | --- | --- |
| `flutter` | `pubspec.yaml` | `screenutil` | `flutter analyze`, `flutter test` |
| `next` / `react` / `vue` / `angular` / `node` | `package.json` | `rem` | detected npm scripts (`lint`, `test`, `build`) |
| `web` | `index.html` | `rem` | — |
| `generic` | fallback | `px` | — |

Full schema: [`docs/CONFIG.md`](docs/CONFIG.md).

---

## Skills

### Auto-discovery (no asking)
At the start of `/design` and `/update-design`, the agent runs `skills scan --json` and silently applies relevant project/global skills based on their `SKILL.md` name/description. Common locations are scanned automatically:

- Project: `.opencode/skills`, `.claude/skills`, `.agents/skills`, `.agent/skills`, `skills`
- Global: `~/.config/opencode/skills`, `~/.claude/skills`, `~/.agents/skills`, `~/.agent/skills`
- Custom: `design.config.json` → `skills.paths`

### Adding skills (by path or pasted text)
- `/skills` shows discovered skills + relevance, then offers to add more.
- **Path:** `node scripts/figma.mjs skills add .claude/skills/brand/SKILL.md` (or a folder with `SKILL.md`). Outside-repo paths are stored as `~/…` or absolute paths and referenced.
- **Pasted text:** the agent saves it to `design/figma/skills/<slug>.md` and runs
  `node scripts/figma.mjs skills add --name "<name>" --text-file "<tmp>"`.
- Added skills are always applied by `/design` and listed in `design.config.json` → `skills.additional`.
- Remove with `node scripts/figma.mjs skills remove "<name>"`.

Details: [`docs/SKILLS.md`](docs/SKILLS.md).

---

## CLI reference

```sh
node scripts/figma.mjs --help
node scripts/figma.mjs --version
```

| Command | Description |
| --- | --- |
| `login <token> [--project]` | Verify token via `/v1/me`, store in `~/.cirta-figma/token` (and update existing project token files; `--project` writes `.env.figma`). |
| `verify` | Show connected user. |
| `logout` | Remove stored token(s) (global + project); keep specs. |
| `fetch <link> [--raw f] [--image p] [--svg]` | Whole file or single screen from link. `--raw` rebuilds from a saved API JSON fixture offline; `--image` attaches a local PNG; `--svg` also exports frame SVGs. |
| `update [link\|screen]` | Metadata check first; refresh changed file/screen. |
| `list` | Saved files/screens with spec & png paths and state. |
| `status` | Outdated / not-implemented screens. |
| `mark <screen>` | Mark a screen implemented for its current spec hash. |
| `init [--stack <s>] [--force]` | Create `design.config.json` + `.gitignore` entries. |
| `skills scan [--json]` | Discover + list skills (source, relevance, willUse). |
| `skills add <path> [--name N]` | Register skill by path (folder with `SKILL.md` or `.md`). |
| `skills add --name N --text-file F` (or `--stdin`) | Save pasted skill under `<outputDir>/skills/<slug>.md` and register it. |
| `skills remove <name\|path>` | Unregister an added skill. |

---

## Tokens & security

- Token resolution order: `FIGMA_TOKEN` env → project `.env.figma` → project `.figma-token` → `~/.cirta-figma/token`.
- Tokens are **read-only** Figma personal access tokens; the REST API cannot edit designs.
- Never commit token files (installer/CLI add `.env.figma` and `.figma-token` to `.gitignore`).
- `logout` / `/signout-figma` removes stored tokens everywhere it finds them but keeps downloaded specs.

---

## Verification & honesty

`/design` and `/update-design` must verify before claiming success:

1. Run the commands configured in `design.config.json` → `verify` (`analyze`, `test`, `build`).
2. Compare a rendered screenshot/golden against the screen PNG (measure positions where possible).
3. Report deviations honestly (custom Figma vectors mapped to the project icon library, repo rules overriding shadows, font rasterization differences, etc.).

---

## Documentation

- [`docs/COMMANDS.md`](docs/COMMANDS.md) — every command and flow.
- [`docs/CONFIG.md`](docs/CONFIG.md) — `design.config.json` schema + stack presets.
- [`docs/SKILLS.md`](docs/SKILLS.md) — auto-discovery, adding by path/text, storage.
- [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md) — installing for OpenCode / Claude Code / others, team setup, custom skills paths.
- [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) — Figma 429/Starter limits, auth, PNG/SVG export, fonts, offline mode.

---

## Development

```sh
node --test tests/
```

Tests run fully offline against a synthetic Figma fixture (link parsing, Markdown spec generation + stable hashes, fetch/raw/image, list/status/mark, config init, skills scan/add/remove, installer into a temp skills path).

Exports of `scripts/figma.mjs` used by tests: `parseLink`, `normalizeNodeId`, `hashText`, `buildScreenSpec`, `parseSkillMd`, `discoverSkills`, `slugify`, `fmt`.

---

## License

MIT — see [`LICENSE`](LICENSE).
