# Commands Reference

Nine slash commands (or natural-language intents) drive the workflow. All of
them resolve the CLI from the `cirta-design-figma` skill
(`<skill_dir>/scripts/figma.mjs`) and run it with `node` from the project root.

| Command | Slash file | CLI equivalent |
| --- | --- | --- |
| `/connect-figma` | `commands/connect-figma.md` | `login`, `verify` |
| `/fetch-figma` | `commands/fetch-figma.md` | `fetch` |
| `/setup-figma` | `commands/setup-figma.md` | `init`, `skills scan` |
| `/design` | `commands/design.md` | `list`, `skills scan`, `mark` |
| `/update-design` | `commands/update-design.md` | `status`, `list`, `skills scan`, `mark` |
| `/update-figma` | `commands/update-figma.md` | `update` |
| `/signout-figma` | `commands/signout-figma.md` | `logout` |
| `/skills` | `commands/skills.md` | `skills scan`, `skills add` |
| `/add-skill` | `commands/add-skill.md` | `skills add` |

---

## `/connect-figma` — login only

- Takes a token argument (optional) or asks the user for one.
- Runs `verify` first; if a token is already stored it shows the connected user and stops.
- Runs `login <token>`: verifies via `GET /v1/me`, stores the token in
  `~/.cirta-figma/token` (and updates existing project token files).
- Downloads **nothing**. Never prints the token. Tells the user to run
  `/fetch-figma <link>` next.

## `/fetch-figma [link]` — download specs by link

- If no link is given, asks the user to paste one.
- File link (`https://www.figma.com/design/<key>/...`, no `node-id`) → whole
  file: `INDEX.md` + every top-level frame screen.
- Screen link (`...?node-id=0-667`) → **only that screen**
  (`GET /v1/files/:key/nodes?ids=0:667`).
- URL `node-id=0-667` is normalized to API `0:667`.
- Writes `.md` spec, `.png` screenshot, updates `INDEX.md` and `.sync.json`.
- Prints the script summary (file name, added/updated/unchanged/removed screens,
  saved paths). Does not dump full specs.

## `/setup-figma` — project setup

- Runs `init`: detects the stack, writes `design.config.json`, adds
  `.env.figma`, `.figma-token`, and `<outputDir>/**/.cache/` to `.gitignore`.
- Runs `skills scan` and shows discovered skills.
- Prints next steps. No Figma data is downloaded.

## `/design [screen]` — implement pixel-for-pixel

1. **Silent context load:** `AGENTS.md` / `CLAUDE.md`, `design.config.json`,
   `skills scan --json`; reads `SKILL.md` of every skill with
   `willUse: true` (registered added skills + relevant auto-discovered project
   skills) and applies them. Reports which skills were applied.
2. **Pick screen:** if no argument, runs `list`, shows screens, asks the user.
3. **Resolve paths:** `list` → exact `.md` spec + `.png` screenshot paths.
4. **Read only that screen's** `.md` + `.png` (never raw `.cache/` JSON, no
   other screens).
5. **Implement** using exact sizes/positions/paddings/gaps/radii/colors/
   borders/gradients/typography/overrides and `unitStrategy` from config
   (`screenutil` for Flutter, `rem`/CSS for web, `px` otherwise). Repo rules
   win over conflicting Figma properties; deviations are reported.
6. **Verify:** runs configured `verify` commands (`analyze`, `test`, `build`)
   and compares a rendered screenshot/golden against the PNG.
7. **Mark implemented:** `mark "<screen name or node id>"`.

## `/update-figma [link|screen]` — refresh specs

- Runs `update [arg]` or `update`.
- With a node link/screen: fetches only that node and reports unchanged vs updated.
- Without arg (whole file): calls `GET /files/:key?depth=1` metadata first.
  If version + `lastModified` match and files exist → prints
  `Up to date … nothing changed in Figma` and makes **no download**.
  Otherwise full sync; prints added/updated/removed screens.
- Tells the user to run `/update-design` if screens changed.

## `/update-design [screen]` — apply spec deltas to code

1. Silently loads project context + skills.
2. Runs `status` → outdated (spec changed since implementation) and
   not-implemented screens.
3. If no arg: if nothing outdated, reports all current and stops; otherwise
   lists outdated screens and asks which (or all).
4. For each: reads only its `.md` + `.png`, compares with current code,
   applies needed changes, verifies, then `mark`.

## `/signout-figma` — disconnect

- Runs `logout`: removes `~/.cirta-figma/token`, project `.env.figma`,
  `.figma-token`. Keeps `design/figma/` specs and screenshots.

## `/skills` — inspect + add more

- Runs `skills scan` and displays discovered skills (`added`, `project`,
  `global`) with relevance and `willUse`.
- Then asks whether to add more by path, pasted text, or `done`.
- Path → `skills add "<path>"`.
- Pasted text → save to temp file → `skills add --name "<name>" --text-file "<tmp>"` → delete temp.

## `/add-skill [path]` — register a skill

- Path: folder with `SKILL.md` or a `.md` file → `skills add "<path>"`.
- Text: asks for a name (if needed), writes temp file, runs
  `skills add --name "<name>" --text-file "<tmp>"`, deletes temp file.
- Registered skills are applied automatically by `/design` and `/update-design`.
