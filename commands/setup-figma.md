---
description: Set up the Figma framework in this project (design.config.json + .gitignore)
---

Set up the current project for the `cirta-design-figma` workflow.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Run `node <cli> init` — detects the stack (Flutter, React/Next/Vue/Angular, web, generic), writes `design.config.json`, and updates `.gitignore` with `.env.figma`, `.figma-token`, and `<outputDir>/**/.cache/`.
2. Show the generated config summary (stack, designSize, unitStrategy, outputDir) and the path of `design.config.json`.
3. Run `node <cli> skills scan` and show the discovered project/global skills (name, source, relevance) that `/design` will use automatically.
4. Tell the user what to do next: `/connect-figma` (if not connected), `/fetch-figma <link>`, then `/design <screen>`. Mention they can adjust `verify` commands or `designSize` in `design.config.json`, and run `/add-skill` to register extra skills.
5. Do not download Figma data in this command.
