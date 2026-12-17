# Project Skills Integration

The framework combines Figma specs with the skills already used in a project,
automatically, and lets the developer add more by **path** or **pasted text**.

## 1. Auto-discovery (`skills scan`)

`node scripts/figma.mjs skills scan [--json]` scans:

**Project locations (relative to the project root):**
- `.opencode/skills`
- `.claude/skills`
- `.agents/skills`
- `.agent/skills`
- `skills`

**Global locations (per user):**
- `~/.config/opencode/skills`
- `~/.claude/skills`
- `~/.agents/skills`
- `~/.agent/skills`

**Custom locations:** `design.config.json` → `skills.paths`.

For each directory it recognizes:
- a `SKILL.md` directly inside (a skill folder), or
- subdirectories containing `SKILL.md`, or
- flat `.md` files (except `README.md`).

Each skill's YAML frontmatter (`name`, `description`) is parsed; if missing,
the first heading/paragraph is used.

### Relevance and automatic use

Skills are flagged **relevant** when their name/description matches UI/design/
stack keywords (`design`, `figma`, `flutter`, `frontend`, `react`, `vue`,
`angular`, `web`, `css`, `tailwind`, `style`, `theme`, `component`, `layout`,
`accessibility`, `responsive`, `token`, `icon`, `screen`, `ui`, `ux`).

`willUse: true` when the skill is:
- a **registered added skill** (`source: added`) — always applied, or
- an auto-discovered skill with `relevant: true`.

`/design` and `/update-design` run `skills scan --json`, read the `SKILL.md` of
every `willUse: true` skill, apply them together with `AGENTS.md` and the
Figma spec, and report the applied skills in the summary — **without asking
the user**.

## 2. Adding skills

### By path

```sh
node scripts/figma.mjs skills add .claude/skills/brand/SKILL.md
node scripts/figma.mjs skills add ~/.config/opencode/skills/ui-ux-pro-max
node scripts/figma.mjs skills add ./my-skills/my-skill --name "My Skill"
```

- A directory must contain `SKILL.md`.
- The path is stored as a **reference**, not copied:
  - inside the project → project-relative POSIX path
  - inside the user's home → `~/…`
  - elsewhere → absolute path
- Name/description are read from the file's frontmatter; `--name` overrides.

Registered entries are saved to `design.config.json`:

```json
{
  "skills": {
    "additional": [
      { "name": "brand-guidelines", "path": ".claude/skills/brand/SKILL.md" },
      { "name": "ui-ux-pro-max", "path": "~/.config/opencode/skills/ui-ux-pro-max/SKILL.md" }
    ]
  }
}
```

### By pasted text

```sh
node scripts/figma.mjs skills add --name "optium-ui" --text-file .cirta-figma-skill.tmp.md
# or pipe the text:
cat skill.md | node scripts/figma.mjs skills add --name "optium-ui" --stdin
```

- The text is saved to `design/figma/skills/<slug>.md` (inside the project, so
  it travels with the repo).
- If the text has no YAML frontmatter, the CLI wraps it with `name` and
  `description` derived from the text/name.
- Registered with `"inline": true`.

In `/skills` and `/add-skill`, the agent asks for a path or pasted text, writes
pasted text to a temp file, runs the CLI, then deletes the temp file.

### Removing

```sh
node scripts/figma.mjs skills remove "brand-guidelines"
```

Removes the entry from `skills.additional` (the source file / inline file is
left untouched).

## 3. How `/design` uses skills

1. Runs `skills scan --json`.
2. Reads `AGENTS.md` / `CLAUDE.md` + `design.config.json` + each
   `willUse: true` skill's `SKILL.md`.
3. Applies them while implementing the chosen screen; repo rules/config win if
   a skill conflicts with a Figma property (deviation is reported).
4. Summary lists applied skills, e.g. `Applied skills: flutter-ui-essentials,
   ui-ux-pro-max`.
5. Newly added skills are picked up on the next scan; no config migration is
   needed.

## 4. `/skills` and `/add-skill` commands

- **`/skills`** — runs `skills scan`, shows discovered skills grouped by source
  with relevance and `will use`, then asks: *“Do you want to add more skills?
  Provide a path, paste the skill text directly, or type done.”*
- **`/add-skill`** — adds one skill from `$ARGUMENTS` if given, otherwise asks
  for a path or pasted text.

Neither command downloads Figma data or modifies existing project skills.
