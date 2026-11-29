# RoomCraft AI

A browser-based interior design studio. Plan a room to scale, drag in furniture, set wall and floor finishes, collect inspiration on a mood board, and track the budget as you go.

Built with plain HTML, CSS, and vanilla JavaScript. No backend, no build step, no frameworks, no paid APIs, and no external services. Your work saves automatically in the browser (localStorage).

> All furniture, prices, paint colors, materials, and inspiration images are **demo assets** drawn in code for illustration. They are labeled "Demo" throughout the app and do not represent real products or brands.

## Preview locally

**Option 1: open the file**
Double-click `index.html`. It runs directly from disk in Chrome, Edge, Safari, and Firefox.

**Option 2: run a small local server** (recommended if you plan to keep developing)

```bash
cd "RoomCraft AI"

# Python 3 (preinstalled on macOS)
python3 -m http.server 8080

# or Node
npx serve .
```

Then open http://localhost:8080.

To test on a phone, run the server, connect the phone to the same Wi-Fi, and open `http://<your-computer-ip>:8080`.

## Features

| Area | What it does |
|---|---|
| Room setup | Name, width, length, ceiling height, room type presets, and six design styles that can apply a wall and floor palette |
| 2D planner | To-scale SVG floor plan with dimension rulers, grid, snap (3 inch grid, 15 degree angles), live wall clearance guides while dragging, a rotate handle, and item labels |
| Drag and drop | Drag from the furniture panel into the room, then move and rotate pieces. Each placed piece adds its demo price to the budget right away. Pointer Events power one code path for mouse, pen, and touch. Tap a card to place it in the center |
| Furniture panel | 25 demo pieces across seating, tables, bedroom, storage, lighting, rugs, and decor, with search and category filters. Every piece can be recolored |
| Colors | Six one-tap modern wall and floor pairings, 12 demo paint colors plus a custom picker for walls, and six floor finishes (oak, parquet, stone tile, terrazzo, concrete, carpet) with tone swatches |
| Mood board | Upload images (or drop or paste them), add image links, demo inspiration cards, demo material swatches, colors, and style notes that start from the room's design style. Drag the grip to reorder. Filter by type. Apply a color card to the walls in one tap |
| Budget | Groups placed items with quantity controls and editable unit prices, optional paint and flooring estimates from the room size, other costs, sales tax, a target with remaining balance, CSV download, and print |
| Dashboard | Room summary, a perspective color preview, area and floor coverage, live total with a target meter, an editable target, a change indicator each time the total moves, a running budget by category, palette, item list, and a rule-based design assistant (offline) |
| Project | Undo and redo, export the floor plan as PNG, export and import the full project as JSON, load the sample, or start a blank room |

### Keyboard shortcuts (Design view)

| Keys | Action |
|---|---|
| Arrow keys | Nudge the selected piece 1 inch (Shift for 1 foot) |
| R / Shift+R | Rotate 45 degrees |
| Ctrl/Cmd + D | Duplicate |
| Delete / Backspace | Remove |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z | Undo, redo |
| Esc | Deselect |

### On mobile

The layout switches to a bottom tab bar (Design, Mood, Budget, Summary). The floor plan stays pinned at the top while you scroll the tools. Swipe the furniture strip sideways to browse, and drag a card upward onto the plan to place it.

## Project structure

```
index.html          App markup, icon sprite, dialogs
css/styles.css      Design system, layout, responsive rules, print styles
js/util.js          Helpers: DOM, money, color math, toasts, confirm dialog
js/catalog.js       Demo furniture catalog and top-down vector art, paints, floors, styles
js/assets.js        Demo material swatches, inspiration illustrations, sample project
js/store.js         State, localStorage persistence, undo and redo, import and export
js/planner.js       SVG planner: rendering, drag and drop, rotate, guides, PNG export
js/moodboard.js     Mood board: uploads, links, materials, colors, notes, reorder
js/budget.js        Budget math and the budget view
js/dashboard.js     Summary panel, color preview, design assistant tips
js/app.js           App shell: navigation, room setup, furniture panel, color controls
```

Scripts are plain (non-module) files loaded in order, which is why the app works from `file://` without a server.

## Notes and limits

- **Storage.** Everything is stored in this browser only. Uploaded images are resized to 1400px JPEGs to stay within the roughly 5 MB localStorage limit. Use Project > Export project file to back up or move a design to another browser.
- **Units.** Imperial (feet and inches). The plan stores positions in inches.
- **Budget math.** Paint assumes 2 coats, 350 sq ft per gallon, and a 15 percent deduction for doors and windows. Tax applies to furniture and paint. All prices are editable.
- **Browser support.** Current Chrome, Edge, Safari (macOS and iOS), and Firefox.

## Ideas for a later backend phase

- User accounts and cloud-saved projects (Supabase, Firebase, or a WordPress REST endpoint)
- A real product feed with affiliate links in place of the demo catalog
- Doors, windows, and multi-room floor plans
- AI layout suggestions and image-based style matching through a server-side API
