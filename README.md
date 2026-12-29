# CADBuddy

CADBuddy is an interactive, mobile-friendly 2D and 3D CAD learning app. You draw with exact coordinates, solve drawing challenges, earn XP, and build simple 3D models from solids.

Accuracy comes first: all drawing geometry lives in **world units** (millimetres), and screen pixels are handled separately.

## Run it

```bash
bun install        # installs three.js and vite
bun run dev        # http://127.0.0.1:5173
bun test           # 153 automated checks (coordinate math, parser, history, challenges, 3D, export)
bun run build      # production build into dist/
```

## Features

### 2D Sketch

- **Cartesian coordinate system**: +X right, +Y up, origin marked on the canvas. Zoom and pan never change stored geometry.
- **Tools**: Select/Move, Line, Circle, Rectangle, Pan. Draw by clicking two points or by dragging (mouse or touch).
- **Coordinate input** in the command console:
  - Absolute: `50,30` or `-50, 12.5`
  - Relative: `@50,20` (from the previous point or the command's base point)
  - Polar: `@100<45` (radius `<` angle in degrees, counter-clockwise from +X); `100<45` is polar from the origin
  - Invalid or non-finite input is rejected with a clear message and never creates geometry.
- **Commands**: `LINE` (`L`), `CIRCLE` (`C`), `RECT`/`RECTANGLE` (`REC`), `UNDO`, `REDO`, `FIT`, `GRID`, `DELETE`, `CLEAR`, `HELP`. `LINE` chains points until you press Enter, right-click, or Esc.
- **Grid snap** to 5 world units (toggle with `G` or the Snap button).
- **Inspector** shows exact coordinates and measurements (length, angle, radius, diameter, area). You can edit any value; invalid values are rejected and never applied.
- **Undo / redo** for create, move (drag), delete and inspector edits. A new action after undo clears the redo history.
- **Live previews** with length, angle, radius, and width × height readouts, plus handles and dimension labels on the selected object.
- **Exports**: SVG (vector, exact units, +Y up) and PNG.

### 3D Model

- **Solids**: Box, Cylinder, Sphere, Cone. They stand on the ground plane (Y = 0) and grow toward +Y. Units: mm.
- **Camera**: drag to orbit, right-drag or two fingers to pan, wheel or pinch to zoom. View presets: Iso, Top, Front, Right, Fit.
- **Inspector**: edit dimensions, name, position (X, Z) and rotation (X, Y, Z) with live mesh updates. Volume and surface area are shown in mm³ / mm².
- **Selection** by click/tap (raycast) with highlight.
- **Export STL** (ASCII, millimetres, world coordinates) for all solids.
- Undo / redo for add, edit and delete.

### Learning dashboard

- **7 drawing challenges** validated against the real geometry (object types, positions, dimensions, tolerance ±0.5 units). Wrong drawings are rejected; extra objects are allowed.
- **XP and levels** (100 XP per level). XP is awarded only for a validated drawing and only once per challenge.
- **6 achievements** (first 2D object, first 3D solid, first challenge, inspector edit, export, all challenges).
- **Progress and drawings persist** in `localStorage` (theme, snap setting, active challenge and workspace mode too).

### Interface

- Dark and light themes, glassmorphism panels, animated toolbar/XP/toasts, boot screen, responsive layout with slide-over panels on phones, `prefers-reduced-motion` support.
- Canvases use `touch-action: none` so drawing and orbiting do not scroll the page.

## Keyboard shortcuts (desktop, 2D sketch)

| Key | Action |
| --- | --- |
| `V` `L` `C` `R` `H` | Select, Line, Circle, Rectangle, Pan |
| `G` | Toggle grid snap |
| `F` | Zoom to fit |
| `+` / `-` | Zoom in / out |
| `Esc` | Cancel command or drag |
| `Del` / `Backspace` | Delete selected object or solid |
| `Ctrl+Z` / `Ctrl+Y` (or `Ctrl+Shift+Z`) | Undo / redo |

## Technologies

- JavaScript (ES modules)
- Vite 6
- Three.js 0.170
- Bun (test runner and package manager)
- HTML and CSS (no framework)
- localStorage for persistence

## Live demo

- GitHub Pages: https://mechsec90.github.io/cadbuddy/ (after Pages is enabled)
- Freebuff (optional): https://cadbuddy-wvgc48.freebuff.site

## Screenshots

Screenshots are stored in `docs/screenshots/`.

![CADBuddy 2D workspace](docs/screenshots/2d-workspace.png)
![CADBuddy 3D workspace](docs/screenshots/3d-workspace.png)

## Deployment

See `DEPLOYMENT.md` for GitHub Pages and independent hosting steps.

## Project structure

```
index.html               page shell
src/styles.css           themes, layout, animations
src/main.js              app controller (state, dashboard, inspector, console, exports)
src/ui/sketch2d.js       2D canvas renderer + pointer/touch input
src/ui/viewer3d.js       Three.js scene, orbit controls, raycast selection
src/core/viewport.js     worldToScreen / screenToWorld, zoom, pan, fit, grid step, snap
src/core/parser.js       coordinate and number validation
src/core/geometry.js     2D objects, bounds, hit testing, patches
src/core/history.js      undo/redo snapshots
src/core/commands.js     LINE / CIRCLE / RECT command engine
src/core/challenges.js   challenge definitions + geometry validation
src/core/progress.js     XP, levels, achievements
src/core/solids3d.js     3D solid model, dimensions, mesh generation
src/core/export.js       SVG, PNG canvas, STL export
tests/                   bun test suites for all core modules
```

## Known limits (MVP)

- 2D: only lines, circles and rectangles. No arcs, trimming, offset, fillet or constraints.
- Selection moves one object at a time; there is no rubber-band multi-select.
- 3D: primitives only. No boolean operations, no face/edge editing, no STL import. Rotation is available, but the *Fit view* and placement still use ground-plane (Y = 0) positions.
- STL export writes one combined shell; it is intended for simple models.
- PNG raster size is capped at 2000 px on the longer side.
- No cloud sync or accounts. Data stays in this browser's `localStorage`.
