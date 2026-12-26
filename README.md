# Design Desk (formerly RoomCraft AI)

A browser-based interior design studio. Plan a room to scale, drag in furniture, set wall and floor finishes, collect inspiration on a moodboard, and track the budget as you go.

Built with plain HTML, CSS, and vanilla JavaScript. No backend, no build step, no frameworks, no paid APIs, and no external services. Your work saves automatically in the browser (IndexedDB), one record per home, with photos stored as files.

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

## Requirements

- Any current browser: Chrome, Edge, Safari (macOS and iOS), or Firefox.
- Optional, for a local server: Python 3 (already on macOS) or Node.js 18 or newer.
- Nothing to install, build, or compile.

## Accounts and sync (your own server)

Design Desk includes a small PHP API in `api/` that runs on the same xCloud site. The app sits behind a sign-in wall: nothing opens until you sign in, and the server only returns the homes your account may open.

- **Who sees what.** Owners see every home in the studio. Designers see the homes they created plus homes an owner shares with them (Share button on a home card). Catalogs and palettes are shared by the whole studio. A `client` role is reserved for the client portal: clients will see only the homes they are invited to, read only.
- **Demo.** "Explore the demo" on the sign-in screen opens a sample home in memory only. Nothing is read from or saved to the browser.
- **Moving browser-only homes.** Homes created before the sign-in wall (kept only in a browser) are sent to your account the first time you sign in from that browser.
- **Offline.** A browser that was signed in before can keep working on its own copy when the server is out of reach; changes sync when it reconnects. Signing out clears the browser's copy.

- **First account.** The first person to sign in creates the studio owner account. This needs the one-time setup code stored in the site's `.env` file (`RC_SETUP_CODE`). After that, the code does nothing.
- **Designers.** The owner opens **Team and invites** from the account menu, enters a designer's email, and the invite is emailed to them. The link also shows on screen to copy. Links work once and expire after 7 days.
- **Owners.** A studio can have several owners. In Team and invites, use **Make owner** or **Make designer** next to a person. To hand the studio over, make the new person an owner, then step down. The server never lets the last owner be demoted.
- **Forgot password.** "Forgot password?" on the sign-in screen emails a reset link (rate limited, and the answer is the same whether or not the email has an account). The owner can also send a sign-in link from Team and invites.
- **Email.** Sent through Resend's API. Set `RC_RESEND_KEY` and `RC_MAIL_FROM` (for example `Design Desk <notifications@mail.example.com>`) in the site's `.env`. Without them, links are shown on screen to copy and Forgot password tells people to ask the owner.
- **Sync.** Homes, catalogs, palettes, and photos save to the account and stay in the browser as an offline copy. Changes made offline sync when the connection returns. If the same home is changed in two places, the later save is kept as a separate "(conflict copy)" home, so nothing is lost.
- **Sign out** removes the browser's copy. The account keeps everything.
- **Security.** Passwords are hashed, sessions are random tokens stored only as keyed hashes, cookies are HttpOnly and SameSite, sign-in and link attempts are rate limited, and every home, library, and photo request is checked against the signed-in person's studio on the server, and every home request against the homes that person may open (owner, creator, or shared).

Server settings live in the site's `.env` (never in this repo): `RC_DB_HOST`, `RC_DB_NAME`, `RC_DB_USER`, `RC_DB_PASS`, `RC_APP_KEY` (64 random hex characters), `RC_SETUP_CODE`, and optionally `RC_PUBLIC_URL` once the app has its own domain. `RC_LINK_URL` (optional) sets the address used in invite and sign-in links; point it at an older address that forwards to the app while a new domain builds email reputation. Opened from a file or a plain static server, only the demo is available.

## Homes, backups, and resetting

- The app opens on **Homes**. Each home has client details (client, address, contact, status, whole-home target, notes) plus its own rooms, moodboard, budget, and design book. Palettes are a library shared by every home.
- Each home has its own link (`#h/<home id>/<view>`), so two homes can be open in two tabs. If the same home is open twice, both tabs show a notice, and a tab that falls behind offers Load latest.
- New home: start blank, from the sample design, or as a copy of another home. Homes can be duplicated, archived, exported, and deleted from their card.
- Project > Export this home saves one home as a file, photos included. Import adds it as a new home (older project files work too). Project > Back up all homes saves everything; restoring a backup adds only the homes you do not already have.
- Data lives in the browser's IndexedDB database `roomcraft` (stores `homes`, `meta`, `media`). The first time the new version runs it moves the old single project (localStorage `roomcraft.project.v1`) into the first home and keeps a copy under `roomcraft.project.v1.backup`.
- To wipe everything, delete the `roomcraft` database in the browser's developer tools (Application > IndexedDB), then reload.
- In a private window that blocks storage, the app still works but shows Not saved. Export before closing.

## Furniture catalogs

- **Catalogs** (Furnish panel or Project menu): "My pieces" plus one catalog per brand, shared by every home. Each catalog, and the demo set, can be switched on or off for the furniture panel. Placed pieces stay put.
- **Import** a brand's product list from CSV or Excel (.xlsx). Columns are matched automatically (name, SKU, category, width, depth, height or a single dimensions column, trade cost, client price, links, photo link, finish) and the match is saved per brand, so the next price list imports in one step. Sizes in inches or cm; fractions like 23 5/8 work. Rows missing a size are imported with a typical size and flagged "Check size". Re-importing updates pieces by SKU or name instead of duplicating them.
- **Add a piece** by hand with a product photo. White studio backgrounds are removed in the browser.
- Each piece is drawn on the plan from its category at its real size. Its photo shows on furniture cards, in the wall elevations, and in the design book.
- **Pricing**: trade cost plus a markup per catalog, or a fixed client price. Rooms, budgets, and the design book show the client price; trade cost stays in the catalog window.
- Exported homes carry the catalog pieces they use (with photos); a backup carries every catalog.

## Features

| Area | What it does |
|---|---|
| Room setup | Name, width, length, ceiling height, room type presets, and six design styles that can apply a wall and floor palette |
| 2D planner | To-scale SVG floor plan with dimension rulers, grid, snap (3 inch grid, 15 degree angles), live wall clearance guides while dragging, a rotate handle, and item labels |
| Drag and drop | Drag from the furniture panel into the room, then move, rotate, and resize pieces. Drag any corner of a selected piece to resize it (the opposite corner stays put, Shift keeps proportions, and Snap rounds to 3 inches). Reset size returns it to the catalog size. Rename any piece by clicking its name in the selection bar or double-clicking it on the plan; custom names always show on the plan and in the summary, and clearing the field restores the catalog name. Each placed piece adds its demo price to the budget right away. Pointer Events power one code path for mouse, pen, and touch. Tap a card to place it in the center |
| Furniture panel | 47 demo pieces across seating, tables, bedroom, storage, lighting, rugs, decor, media, and wall categories, with search and category filters. Most pieces can be recolored |
| Media room | A Media room type (18 x 15 ft) with theater seating, media recliners, a ceiling projector, tower speakers, a subwoofer, an AV rack, 55 to 85 in TVs, a 120 in projection screen, a soundbar, and acoustic panels. A new Media room can start from a suggested layout with dark walls and carpet |
| Wall view | Switch the planner between Floor plan and Walls, then pick the North, East, South, or West wall. Each wall is drawn head-on to scale with the room's paint color, and the furniture against it shows as silhouettes. Drag art, TVs, mirrors, shelves, sconces, and panels onto the wall, move them, or resize from a corner. A dashed line marks 57 in (standard art center), the bar shows the center height and the gap above the furniture below, and snap lines up centers. Wall pieces show as bars on the floor plan; click one to jump to that wall. Window and doorway markers are free reference pieces |
| Rooms | A project holds any number of rooms. The room switcher in the header lists every room with its total and a whole-home estimate, and adds, duplicates, reorders, or deletes rooms. Each room keeps its own plan, walls, colors, moodboard, and budget |
| Design book | One view for the moodboard and the printable book. On screen: the book details, the cover, then the live moodboard for the room you are in (switch rooms from the header), then the remaining pages. In print or PDF: a cover with the book title, client, and whole-home estimate, a moodboard page for each room (palette, design direction notes, inspiration and material images with captions, and color cards), one page per room with the floor plan, wall elevations, palette, design direction, budget, and piece list, then a whole-home budget table. Print it, or choose Save as PDF in the print dialog |
| Colors | Six one-tap modern wall and floor pairings, 12 demo paint colors plus a custom picker for walls, and six floor finishes (oak, parquet, stone tile, terrazzo, concrete, carpet) with tone swatches |
| Your palettes | Add your own color palettes from the Colors panel or Project menu. Upload Adobe swatch files (.ase, from Adobe Color, Illustrator, Photoshop, InDesign), Photoshop swatches (.aco), GIMP palettes (.gpl), JSON or design token files, CSV, CSS, or any text with hex or rgb colors. Upload a photo and the app pulls its main colors. Paste hex codes or a Coolors link. Or connect an API: The Color API (free, no key) builds a harmony from any starting color, and any https link that returns JSON or text with colors works too, with an optional key header. API palettes can be refreshed. Keys stay in that browser only and never go into exported project files (the service must allow browser requests, CORS). Palettes are shared by every room, travel in the project file, and are kept when you import another project. Tap a color to apply it to the walls, the floor tone, or the moodboard |
| Moodboard | Lives in the Design Book view. Upload images (or drop or paste them), add image links, demo inspiration cards, demo material swatches, colors, and style notes that start from the room's design style. Drag the grip to reorder. Filter by type. Apply a color card to the walls in one tap |
| Budget | Groups placed items with quantity controls and editable unit prices, optional paint and flooring estimates from the room size, other costs, sales tax, a target with remaining balance, CSV download, and print |
| Proposals and invoices | Opens from the Budget view or the Project menu. Pick rooms and get a branded page with itemized or per-room pricing, an extra markup the client never sees, a design fee, sales tax, a deposit schedule, terms, and signature lines, then save it as a PDF from the print dialog. Drafts follow the budget; once marked sent, accepted, or paid the numbers are frozen. Invoice the deposit and then the balance from an accepted proposal, or invoice the budget directly. Studio details (logo, contact info, how to pay, default terms, numbering) are shared by every home |
| Dashboard | Room summary, a perspective color preview, area and floor coverage, live total with a target meter, an editable target, a change indicator each time the total moves, a running budget by category, palette, item list, and a rule-based design assistant (offline) |
| Project | Undo and redo, export the floor plan as PNG, export and import the whole design book as JSON (older single-room files still import), load the sample into the current room, or clear the current room |
| Sharing | Open Graph and Twitter card tags with a 1200 x 675 social thumbnail (`assets/og-image.jpg`). The tags use the live demo URL; change `og:url` and the image URLs in `index.html` if you host it elsewhere |

### Keyboard shortcuts (Design view)

| Keys | Action |
|---|---|
| Arrow keys | Nudge the selected piece 1 inch (Shift for 1 foot) |
| R / Shift+R | Rotate 45 degrees |
| Ctrl/Cmd + D | Duplicate |
| Delete / Backspace | Remove |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z | Undo, redo |
| Esc | Deselect |
| Shift while dragging a corner | Resize and keep proportions |

### On mobile

The layout switches to a bottom tab bar (Design, Mood, Budget, Summary). The floor plan stays pinned at the top in a compact size while you scroll the tools. Swipe the furniture strip sideways to browse, and drag a card upward onto the plan to place it.

## Customize

All demo content lives in plain JavaScript arrays, so most changes are a single edit. Reload the page after saving a file.

### Furniture and prices (`js/catalog.js`)

Each catalog entry in `ITEMS` looks like this:

```js
{ type: 'sofa', name: 'Linen Sofa', cat: 'Seating', art: 'sofa', w: 84, d: 36, price: 1450, color: '#D4C3AA', colorable: true, desc: 'Three-seat, deep cushions' }
```

| Field | Meaning |
|---|---|
| `type` | Unique id. Saved designs refer to items by this id, so do not rename it once in use |
| `name`, `desc` | Label and short description in the furniture panel |
| `cat` | Category. Must match one of the names in `categories` at the bottom of the file |
| `art` | Which top-down drawing to use. Reuse any key in `ART` (sofa, armchair, bed, rug, plant, and so on), or add a new drawing function to `ART` |
| `w`, `d` | Default width and depth in inches. The plan draws everything to this scale. A piece resized on the plan stores its own `w` and `d` in the saved design, and a renamed piece stores its own `label`. Prices do not change with size |
| `price` | Default demo price in dollars. Users can override it in the Budget view |
| `color` | Default fill color |
| `layer` | Optional. `0` draws under other pieces (rugs), `2` draws on top (plants). Default is `1` |
| `h` | Optional height in inches, used to draw the piece as a silhouette in wall view |
| `wall` | `true` for wall pieces. For these, `w` and `h` are the front width and height, `y` is the default center height off the floor, and `art` is a front-view drawing |
| `ref` | Optional. `true` marks a free reference piece (window, doorway) that is left out of the budget |

To add a piece, copy an entry, give it a new `type`, and adjust the rest. It appears in the panel, the planner, and the budget automatically.

### Colors and finishes (`js/catalog.js`)

- `PAINTS`: wall swatches as `{ name, hex }`.
- `FLOORS`: floor finishes as `{ id, name, cost, tone }`. `cost` is the installed price per sq ft used in the budget.
- `FLOOR_TONES`: the small floor tone swatches.
- `COMBOS`: the one-tap Modern pairings. `floor` must be an `id` from `FLOORS`.
- `STYLES`: the six design styles on the Room tab, each with a wall color, floor, tone, and accent colors.
- `ROOM_PRESETS`: room types with default width and length in feet.

### Starting values (`js/store.js`)

`defaults()` sets the starting room size (in inches), colors, budget target, sales tax, paint price per gallon, and default extra costs. `sample()` sets the sample design's target.

### Sample design and moodboard (`js/assets.js`)

`STARTERS` holds suggested layouts for new rooms by room type (currently `media`): colors, budget target, floor pieces, and wall pieces. Add an entry keyed by a `ROOM_PRESETS` id to offer a starter for that type. `sampleWalls()` places the sample wall pieces. `sampleItems()` places the sample furniture (positions in inches from the top left corner of the room). `sampleMood()` builds the sample moodboard. `materials` and `inspiration` hold the demo swatches and illustrations offered in the moodboard library.

### Budget assumptions (`js/budget.js`)

`COVERAGE` (sq ft per gallon), `COATS`, and `OPENINGS` (share of wall area taken by doors and windows) drive the paint estimate.

### Look and feel (`css/styles.css`)

Brand colors, radii, shadows, and fonts are CSS variables at the top of the file under `:root`. A "Design Desk brand layer" block at the end of the file applies the gradient to buttons, the nav, totals, and meters.

| Token | Value | Use |
| --- | --- | --- |
| `--clay` / `--brand` | `#6A11CB` | Primary purple: buttons, active states, links |
| `--brand-2` | `#9D35C2` | Secondary purple |
| `--gold` / `--accent` | `#FF7A3D` | Accent orange: highlights, demo labels |
| `--ink` | `#1F1F1F` | Text |
| `--paper` | `#F5F5F7` | Background |
| `--grad` | purple to orange | Primary buttons, meters, headline accent |
| `--serif` | Montserrat | Headings, navigation, key UI |
| `--sans` | Roboto | Body text |

### Brand assets

- `assets/logo.png` is the header logo. Replace it with a transparent PNG of the same proportions (about 3.2 to 1); its display height is set by `.brand-logo` in the CSS.
- `assets/logo-mark.png`, `assets/favicon-64.png`, and `assets/apple-touch-icon.png` are the icon versions.
- Fonts are self-hosted in `fonts/` (Montserrat and Roboto, both under the SIL Open Font License), so the app makes no CDN calls and works offline. Responsive rules are grouped near the end, with breakpoints at 1440, 1280, 1120, 960, and 760 pixels.

## Home screen app (PWA)

Design Desk installs to a phone or iPad home screen and opens full screen like an app.
`manifest.webmanifest` holds the name, colors, and icons (`assets/icon-192.png`,
`assets/icon-512.png`, `assets/icon-maskable-512.png`; iPhone and iPad use
`assets/apple-touch-icon.png`). `sw.js` is a small service worker: pages load network
first (cached copy only when offline), versioned CSS, JS, fonts, and images are cached
as they are used, and `api/` and any `.php` request is never touched. If a release ever
needs every installed copy to drop its cache, bump `CACHE` in `sw.js`.

Note for iPhone and iPad: the home screen app keeps its own sign-in, separate from
Safari, so sign in once inside it with email and password.

## Deploy

The repository is plain static files, so any static host works (xCloud, Netlify, GitHub Pages, S3). Upload the folder as is. The live demo redeploys automatically on every push to the `main` branch.

## Project structure

```
index.html          App markup, icon sprite, dialogs
css/styles.css      Design system, layout, responsive rules, print styles
js/util.js          Helpers: DOM, money, color math, toasts, confirm dialog
js/catalog.js       Demo furniture catalog and top-down vector art, paints, floors, styles
js/assets.js        Demo material swatches, inspiration illustrations, sample project
js/db.js            Storage adapter (IndexedDB, with an in-memory fallback). js/cloud.js syncs every write here to your account
js/store.js         Homes and rooms, saving, migration, undo and redo, home files and backups
js/homes.js         Homes screen, new home and home details dialog, two-tab notice
js/catalogs.js      Your catalogs: spreadsheet import (CSV, Excel), add a piece, photos, markup
js/cloud.js         Sign in, team invites, and sync with your account on the server
api/index.php       Server API: accounts, sign-in links, homes, library, photos (PHP 8, MySQL)
api/core.php        Server config, database tables, sessions, rate limits
js/planner.js       SVG planner: rendering, drag and drop, rotate, guides, PNG export
js/walls.js         Wall elevations: drawing, wall pieces, height and gap guides
js/rooms.js         Room switcher and the add room dialog
js/palettes.js      Your palettes: swatch file, image, paste, and API import
js/book.js          Design book pages and printing
js/moodboard.js     Moodboard: uploads, links, materials, colors, notes, reorder
js/budget.js        Budget math and the budget view
js/proposals.js     Proposals and invoices: pricing, freezing, page layout, studio details
js/dashboard.js     Summary panel, color preview, design assistant tips
js/app.js           App shell: navigation, room setup, furniture panel, color controls
assets/             Logo, favicon, and app icon
fonts/              Self-hosted Montserrat and Roboto (woff2)
```

Scripts are plain (non-module) files loaded in order, which is why the app works from `file://` without a server.

## Notes and limits

- **Storage.** Everything is stored in this browser only. Uploaded images are resized to 1400px JPEGs and saved as files, so storage is limited by free disk space rather than the old 5 MB cap. Use Project > Back up all homes to keep a copy or move to another browser.
- **Units.** Imperial (feet and inches). The plan stores positions in inches.
- **Budget math.** Paint assumes 2 coats, 350 sq ft per gallon, and a 15 percent deduction for doors and windows. Tax applies to furniture and paint. All prices are editable.
- **Browser support.** Current Chrome, Edge, Safari (macOS and iOS), and Firefox.

## Ideas for a later backend phase

- User accounts and cloud-saved projects (Supabase, Firebase, or a WordPress REST endpoint)
- A real product feed with affiliate links in place of the demo catalog
- Doors, windows, and multi-room floor plans
- AI layout suggestions and image-based style matching through a server-side API
