# CADBuddy — Development Status

**Date:** 2026-12-29
**Current phase:** CADBuddy PRO, Phase 1 (3D engine audit and fix) and Phase 2 (monochrome UI) done. Phases 3–10 are pending.
**Live site (production):** https://cadbuddy-wvgc48.freebuff.site
**Preview link:** https://cadbuddy-wvgc48-preview.freebuff.site
**GitHub repository:** https://github.com/mechsec90/cadbuddy

## Completed in the PRO pass (this pass)

### Phase 1 — 3D engine
- Rewrote `src/ui/viewer3d.js`:
  - Two cameras: perspective and orthographic, with a toggle (`#btnOrtho`).
  - `frame()` fits the camera to a bounding box with FOV and aspect taken into account. It adds margin so objects do not clip.
  - Standard views: iso, top, front, right, left, back, bottom, fit, fit-selected, reset. Each transition is a short camera animation.
  - `ensureVisible()` keeps objects in view after a new solid is added.
  - Render-on-change loop; pixel ratio capped by quality setting (high 2, balanced 1.5, low 1).
- Added move / rotate / scale gizmo from `TransformControls` (`three/addons`). Gizmo drags write back real position, rotation and dimension values, so the inspector, volume and STL stay correct. Orbit controls disable while dragging.
- Added primitives: torus, flat plate, hollow tube (box, cylinder, sphere, cone were already there).
- Solid model (`src/core/solids3d.js`): `position.y` (raise above ground), material `color` (hex), `hidden` flag. Validation: finite numbers, minimum sizes, tube inner radius < outer radius, torus tube radius < major radius. Volume and surface area formulas added for the new primitives.
- Scene explorer in the inspector: select, double-click to fit, hide/show toggle.
- Style controls: 5 monochrome material swatches plus a custom colour picker, and a visibility checkbox.
- Inspector actions: Fit selected, Reset transform, Delete. Position Y field added.
- 3D toolbar: views menu, Fit all, Fit selected, Reset, Ortho, Grid, Axes, Wireframe, Edges. Viewer options persist in `localStorage` (`view3d`).
- STL export skips hidden solids and throws if all solids are hidden.
- Fixed torus mesh winding (mesh volume was negative).

### Phase 2 — monochrome UI
- Crowd-free palette: `#080808` page, `#111111` second layer, `#181818` panels, `#222222` cards, `#333333` borders, white / `#A3A3A3` / `#737373` text, `#E5E5E5` accent. Light theme uses `#f4f4f5` with dark ink.
- Added a "Monochrome theme layer" at the end of `src/styles.css`: removes the leftover blue and teal gradients (brand mark, mode switch, XP bar, buttons, badges, challenge numbers, add-solid icons), and adds styles for the explorer, swatches, check rows, toolbar toggles and view menu.
- 2D canvas palette (`src/ui/sketch2d.js`) is now greyscale for dark and light themes. Only the X/Y/Z axis colours stay red, green and blue.
- SVG/PNG export colours changed to the monochrome set (`#0b0b0b` background).
- Reduced-motion rule still applies to all app animations.

## Testing results (this pass)

### AUTOMATICALLY TESTED — `bun test`: 153 pass, 0 fail
- All earlier 148 tests still pass. Updated the solid position shape to `{x, y, z}`.
- New tests: torus / plate / tube defaults, volume and surface-area formulas; closed mesh volume vs formula; cross-dimension rejection (tube, torus, plate thickness); `position.y` raises bounds; colour validation and sanitize; hidden flag; STL skips hidden solids.
- `bun run build`: success (Vite 6).

### MANUALLY TESTED in the live preview (Chromium, 1440×900 and 390×844)
- Added all 7 primitives from the toolbar. Explorer showed 7 rows. `localStorage` saved each solid with the new dimensions and `{x, y, z}` position.
- 3D canvas rendered at 786×822 CSS px (DPR-capped buffer 982×1027). No console errors.
- View menu: Bottom view worked; reset/iso worked. Ortho toggle switched the projection.
- Selected a solid from the explorer; move gizmo and rotate gizmo showed on the selected solid; gizmo mode button state updated.
- Changed material colour with a swatch: sphere turned charcoal, swatch highlighted.
- Mobile 390×844: all 7 primitive buttons and view buttons visible; page width equals viewport width (no horizontal scroll); 2D canvas and 3D canvas both sized and rendered.
- 2D mode still loads and the canvas renders on mobile; page background is `rgb(8, 8, 8)`.
- Tip: after a new deploy, hard-refresh (Ctrl+F5) so the old cached asset URLs are replaced.

### NOT TESTED (this pass)
- Real pointer drag of the gizmo (only its presence, mode switching and state wiring were checked; numeric update on drag was not exercised by automation).
- Real touch orbit / pinch in 3D on a phone.
- Light theme visual review after the palette change.
- Exported SVG / PNG / STL files opened in external tools.
- Screen readers and browsers other than bundled Chromium.

## Remaining PRO phases
- Phase 3: 2D tool expansion (polyline, arc, offset, trim, mirror, rotate, dimension, object snap, ortho, measure) and 2D accuracy audit.
- Phases 4–10: more challenges and learning content, guided lessons, parts/gallery and other sections from the brief, plus final docs and verification.

## Known limitations
- No boolean operations; STL is one combined shell per solid set.
- Undo history is not saved across reload (documents and progress are).
- `CLEAR` uses `window.confirm`.
- The production environment is now published. The GitHub repository is a mirror of this workspace; it is not deployed to GitHub Pages.
