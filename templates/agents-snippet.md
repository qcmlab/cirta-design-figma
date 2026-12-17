<!-- Add this section to your project's AGENTS.md / CLAUDE.md -->

## Design from Figma

- The `cirta-design-figma` skill + project config (`design.config.json`) drive
  Figma-driven UI implementation.
- When implementing a screen from Figma: read ONLY the saved screen spec
  (`design/figma/<key>/screens/*.md`) and its screenshot (`.png`); never read
  raw Figma JSON from `.cache/` or dump full specs.
- Apply relevant project skills automatically (discovered via
  `node <cli> skills scan`) and follow the rules below.
- Convert Figma px values with the configured `unitStrategy`
  (`screenutil` for Flutter, `rem` for web, `px` otherwise).
- Do not claim pixel-perfect completion without verifying: run the configured
  `verify` commands and compare a rendered screenshot against the screen PNG.
- Report deviations honestly (e.g. custom vector glyphs mapped to the project
  icon library, repo rules overriding a Figma property such as shadows).

## Project UI rules (edit for your stack)

- Icons: use the project icon library only (no mixed icon packs).
- Navigation: use the project router only.
- Styling: no shadows unless the design system explicitly allows them.
- Every user-facing string goes through the project i18n/localization layer.
- Localization keys must exist in every supported language.
