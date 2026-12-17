# Distribution & Installation

The framework is distributed as a **single portable skill folder** plus optional
slash-command wrappers. The developer supplies the path to their agent's skills
directory; the installer copies everything there and records the path.

## Package contents

```
cirta-design-figma/
  SKILL.md                  # portable skill entrypoint (frontmatter + workflows)
  README.md
  LICENSE
  commands/                 # slash-command wrappers (optional install)
    connect-figma.md  fetch-figma.md  setup-figma.md  design.md
    update-design.md  update-figma.md  signout-figma.md  skills.md  add-skill.md
  scripts/
    figma.mjs               # zero-dependency Node >= 18 CLI
    install.mjs             # cross-platform installer
    install.ps1 / install.sh
  templates/
    design.config.json  gitignore.txt  agents-snippet.md
  docs/
    COMMANDS.md  CONFIG.md  SKILLS.md  DISTRIBUTION.md  TROUBLESHOOTING.md
  tests/                    # node --test suite + fixtures
```

## Installing on a machine

Run once per machine (or per project):

```sh
node scripts/install.mjs
```

The installer asks for the skills path and offers detected options:

| Agent | Global skills path | Commands path (derived) |
| --- | --- | --- |
| OpenCode | `~/.config/opencode/skills` | `~/.config/opencode/commands` |
| Claude Code | `~/.claude/skills` | `~/.claude/commands` |
| OpenCode (project) | `<repo>/.opencode/skills` | `<repo>/.opencode/commands` |
| Claude Code (project) | `<repo>/.claude/skills` | `<repo>/.claude/commands` |
| Custom | any path you provide | sibling `commands/` or `--commands-path` |

Non-interactive examples:

```sh
node scripts/install.mjs --skills-path ~/.config/opencode/skills --yes
node scripts/install.mjs --skills-path .opencode/skills --yes
node scripts/install.mjs --skills-path ~/.claude/skills --no-commands
```

After install:

- Skill folder: `<skills-path>/cirta-design-figma/`
- Commands: `<commands-path>/*.md` (existing different files are skipped unless
  `--force` is passed)
- Record: `~/.cirta-figma/config.json`

```json
{
  "installs": [
    {
      "skillName": "cirta-design-figma",
      "version": "1.0.0",
      "skillsPath": "C:/Users/me/.config/opencode/skills",
      "skillDir": "C:/Users/me/.config/opencode/skills/cirta-design-figma",
      "commandsPath": "C:/Users/me/.config/opencode/commands",
      "commandFiles": ["add-skill.md", "connect-figma.md", "…"],
      "installedAt": "…"
    }
  ]
}
```

### Update / uninstall / list

```sh
node scripts/install.mjs --list
node scripts/install.mjs --update --force
node scripts/install.mjs --uninstall --skills-path ~/.config/opencode/skills
node scripts/install.mjs --uninstall --all
```

## How agents find the CLI

- **Skills-aware agents** (OpenCode, Claude Code, …) load the skill from the
  skills path and know its base directory; `SKILL.md` tells the agent to run
  `node <skill_dir>/scripts/figma.mjs`.
- **Slash commands** just say “use the `cirta-design-figma` skill”; if the
  skill is not loaded, they list fallback locations including
  `~/.cirta-figma/config.json`.
- **Project-local override**: if a repo vendors `tools/figma/figma.mjs`, the
  agent uses that first.

## Team setup recommendations

1. **Commit per-project artifacts** so teammates and CI have them:
   - `design.config.json`
   - `design/figma/<key>/` specs, PNGs, `INDEX.md`, `.sync.json` (no `.cache`)
   - optional `design/figma/skills/*.md` (pasted-text skills)
   - optional `.opencode/commands/` or `.claude/commands/` wrappers so everyone
     gets the commands without global install
   - an `AGENTS.md` section (see `templates/agents-snippet.md`)
2. Each developer installs the skill once per machine
   (`node scripts/install.mjs --skills-path …`), logs in once
   (`/connect-figma` → token stored in `~/.cirta-figma/token`), and can use it
   across all projects.
3. Do **not** commit `.env.figma`, `.figma-token`, `.cache/`, or tokens.

## Typical onboarding sequence

```
# once per machine
git clone https://github.com/qcmlab/cirta-design-figma.git
node cirta-design-figma/scripts/install.mjs --skills-path ~/.config/opencode/skills

# in any project
/connect-figma
/setup-figma
/fetch-figma https://www.figma.com/design/<key>/...?node-id=0-667
/design <screen>
```

## Why a custom skills path works

The skill folder is self-contained: `SKILL.md` + `scripts/figma.mjs` +
`commands/` + `templates/` + `docs/`. Nothing depends on the repo being at a
fixed location, on OpenCode's default folders, or on the OS path separator.
Only the developer-supplied skills path (and optional commands path) changes.

## Adding support for another agent

- If the agent supports `SKILL.md` folders → point `--skills-path` at its
  skills root.
- If it only supports slash commands/workflows → install with `--no-commands`
  into its skills path (or any folder) and copy `commands/*.md` into its
  command/workflow directory; the prompts invoke the CLI via the skill or the
  fallback paths.
- If it only reads plain instruction files → include `SKILL.md` content as a
  rule/instruction file; the CLI works directly from any shell.
