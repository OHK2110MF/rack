# Rack planner implementation plan

**Goal:** the site described in the spec, tested and ready for GitHub Pages.
**Architecture:** pure model functions (`src/model`), one immutable store (`src/store.ts`), SVG views (`src/ui`).
**Tech stack:** Vite, React, TypeScript, immer, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-28-rack-planner-design.md`

## Review focus
- Damaged or foreign import file: rejected or repaired, never a blank page.
- Shrinking a rack or a slot grid that is in use: refused, never loses gear silently.
- Deleting gear or ports: their cables go too, and undo restores all of it.
- Two tabs open: one never overwrites the other's edits without showing them.
- Power loops (UPS feeding itself): calculation ends.

## Tasks
- [x] 1. Model: types, kinds, factories, placement (`fits`, `firstFree`), copy, delete. Tests: `test/model.test.ts`
- [x] 2. Rules: connector checks, power totals and supply load. Tests: `test/rules.test.ts`
- [x] 3. Geometry: `layout(project, view)` gives every face and port a position; cable paths. Tests: `test/layout.test.ts`
- [x] 4. Store: save, undo, projects, templates, import/export. Tests: `test/store.test.ts`
- [x] 5. Racks page: stage, drag and drop, palette, gear editor, rack editor
- [x] 6. Cables page and Power page
- [x] 7. Browser check of every flow, Pages workflow, README
