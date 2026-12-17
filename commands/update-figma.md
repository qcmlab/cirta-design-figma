---
description: Refresh saved Figma design specs from Figma (whole file or one screen)
---

Refresh the local Figma design specs from Figma.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. If `$ARGUMENTS` is provided, run:
   `node <cli> update $ARGUMENTS`
   (The argument may be a Figma link, a screen name, a slug, or a node ID.)
   If `$ARGUMENTS` is empty, run:
   `node <cli> update`
   (The script checks the stored file against Figma metadata and only re-syncs if something changed. If no design has been fetched yet, tell the user to run `/fetch-figma <link>` first.)
2. If the script reports missing/invalid token, tell the user to run `/connect-figma` first and stop.
3. Report the summary printed by the script (up to date vs added/updated/removed screens with their paths). Do not dump full specs in chat and do not read raw cached JSON.
4. If screens were updated, tell the user they can run `/update-design` to apply the changes to the app code.
