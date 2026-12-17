# Project Configuration (`design.config.json`)

Created in the project root by `init` / `/setup-figma`. All fields are optional
when hand-editing; the CLI/agent uses sensible defaults.

```json
{
  "stack": "flutter",
  "designSize": { "width": 390, "height": 884 },
  "outputDir": "design/figma",
  "unitStrategy": "screenutil",
  "rules": "AGENTS.md",
  "verify": {
    "analyze": ["flutter", "analyze"],
    "test": ["flutter", "test"],
    "build": ["flutter", "build", "web"]
  },
  "skills": {
    "autoDiscover": true,
    "paths": [".design/skills"],
    "additional": [
      { "name": "brand-guidelines", "path": ".claude/skills/brand/SKILL.md" },
      { "name": "optium-ui", "path": "design/figma/skills/optium-ui.md", "inline": true }
    ]
  }
}
```

## Fields

| Field | Default | Description |
| --- | --- | --- |
| `stack` | auto-detected | `flutter`, `next`, `react`, `vue`, `angular`, `react-native`, `node`, `web`, `generic`. Sets defaults for `unitStrategy` and `verify`; it does not lock the agent's implementation choices. |
| `designSize` | `{width: 390, height: 884}` | Reference frame size used when converting Figma px with `unitStrategy` (e.g. Flutter `ScreenUtilInit(designSize: …)`). |
| `outputDir` | `design/figma` | Where specs/screens/sync/cache are written (relative to project root). The CLI adds `<outputDir>/**/.cache/` to `.gitignore`. |
| `unitStrategy` | by stack | How `/design` converts Figma design px to code units: `screenutil` (Flutter `.w/.h/.sp/.r`), `rem` (CSS/Tailwind: divide by 16 for rem, or use project scale), `px` (raw). |
| `rules` | `AGENTS.md` | Rules file the agent should read before implementing (project conventions, icons, router, no-shadows rules, i18n…). |
| `verify` | by stack | Commands the agent must run before claiming success. Keys: `analyze`, `test`, `build` — each an argv array (e.g. `["npm", "run", "lint"]`). Optional `screenshot` command is up to the project. |
| `skills.autoDiscover` | `true` | Scan standard project/global skill directories (`skills scan`). |
| `skills.paths` | `[]` | Extra directories/files to scan for `SKILL.md` / `.md` skills (relative to project or `~/…`). |
| `skills.additional` | `[]` | Registered skills added via `/add-skill` / `skills add`. `path` is project-relative, `~/…`, or absolute; `inline: true` marks pasted-text skills stored under `<outputDir>/skills/`. |

## Stack presets (`init`)

| Detected stack | How it is detected | `unitStrategy` | `verify` defaults |
| --- | --- | --- | --- |
| `flutter` | `pubspec.yaml` | `screenutil` | `analyze`: `flutter analyze`; `test`: `flutter test` |
| `next` | `package.json` deps `next` or `next.config.*` | `rem` | scripts present in `package.json`: `lint` → analyze, `test` → test (unless "no test specified"), `build` → build |
| `react` | `package.json` deps `react` | `rem` | same as above |
| `vue` | `package.json` deps `vue` | `rem` | same as above |
| `angular` | `package.json` deps `@angular/core` | `rem` | same as above |
| `react-native` | `package.json` deps `react-native` | `px` | same as above |
| `node` | any other `package.json` | `rem` | same as above |
| `web` | `index.html` without `package.json` | `rem` | — |
| `generic` | fallback | `px` | — |

Override detection with `node scripts/figma.mjs init --stack <stack>` (use
`--force` to regenerate an existing config; existing `skills` are preserved).

## Generated files layout

```
design.config.json
design/figma/
  skills/                      # pasted-text skills (inline:true)
  <fileKey>/
    INDEX.md
    .sync.json
    .cache/                    # gitignored raw API responses
    screens/
      <slug>.md
      <slug>.png
    assets/svg/                # only with `fetch --svg`
```

`.gitignore` additions made by `init`:

```
.env.figma
.figma-token
design/figma/**/.cache/
```

## `.sync.json`

```json
{
  "fileKey": "jwAesshTh2lmEoyrlRKleZ",
  "fileName": "Untitled",
  "version": "2433924367140997639",
  "lastModified": "2026-12-17T11:20:41Z",
  "updatedAt": "2026-12-17T13:51:02Z",
  "screens": {
    "0:667": {
      "name": "Mobile — Workspace Selector (Light Mode)",
      "slug": "mobile-workspace-selector-light-mode",
      "order": 0,
      "md": "screens/mobile-workspace-selector-light-mode.md",
      "png": "screens/mobile-workspace-selector-light-mode.png",
      "width": 390,
      "height": 884,
      "specHash": "…",
      "fetchedAt": "…",
      "implementedHash": "…",
      "implementedAt": "…"
    }
  }
}
```

- `specHash` is FNV-1a 64 over the deterministic Markdown spec (no timestamps
  inside the spec), so unchanged screens keep the same hash across syncs.
- `implementedHash` records the spec hash the implementation was verified
  against. If Figma changes the spec, `status` reports the screen as `outdated`.
