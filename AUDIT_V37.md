# Timms Vision v37 — Usability, Parity & Codebase Audit Report

**Date:** December 29, 2026  
**Audited Baseline:** `main` (`ab04d92` → v37 stabilization pass)  
**Production URL:** https://app.timmsvision.workers.dev  
**Codebase Footprint:** 30 project files (~1.45 MB total JS/HTML/config, zero-build ES5/vanilla architecture on Cloudflare Workers + KV)

---

## 1. `My Porch 2.0` vs. `My Porch (Legacy Ref)` Parity Findings (Fixed in v37)

Comparing `My Porch 2.0` (`my-porch-v2`, native unified engine) against `My Porch (Legacy Ref)` (`porch-default`, untouched ground-truth reference) surfaced **5 concrete visual & structural discrepancies**, all fixed directly in v37:

| # | Discrepancy Found | Root Cause | v37 Fix Applied |
|---|---|---|---|
| 1 | **~5" open vertical gaps at both front corners** in `Finished` and `Dry-In` views | `addExteriorEnvelopeLayers()` extruded exterior OSB, House Wrap, and Flat Hardboard Siding only to `±wallLen/2` (interior width), stopping short of the outer face of the shared 4×4 corner posts (`~4.7"` outward). | Extended exterior OSB, Wrap, and Siding panels cleanly to miter tightly around BOTH shared front 4×4 corner posts (`front` ±`ext`, `left`/`right` front corner `ext - 0.05"`), and placed flush `1×4` corner boards on the outer mitered corners (`construction-stack.js`). Zero corner gap, zero Z-fighting. |
| 2 | **`0.58"` misalignment between 4×4 corner posts and infill wall framing** | `buildPostFrameCorners()` placed corner posts at `±(half + 1.75")`, while `addOuterWallLayers()` placed wall studs at `frameOut = 0.08 + subT + studD/2 = 2.33"` outward. | Aligned all 4×4 corner posts (`buildPostFrameCorners`) strictly to `frameOut = 0.08 + m.substrateT + m.studD/2` and sized post height to `wallH - 5.0"` so posts, PT plates, studs, and overhead beam sit 100% coplanar (`construction-stack.js`). |
| 3 | **Only 1 flat 2×4 header board rendered instead of Double Flat 2×4** | Overhead roof beam occupied `5.5"` (`86.5"→92"`), leaving only `2.5"` above the `84"` laser line, failing the `hdrH >= 2.8"` guard for the second flat 2×4 header board. | Sized the post-frame overhead roof beam to `5.0"` (`87.0"→92.0"`), creating an exact `3.0"` slot (`84.0"→87.0"`) where BOTH stacked flat 2×4 header boards sit flush between the `84"` red laser datum and the overhead beam (`construction-stack.js`). |
| 4 | **Redundant king studs colliding with interior 4×4 bay posts** | `buildWallFramingMembers()` placed full `1.5"` king + `1.5"` jack studs beside every opening even in `5.0"` post-frame bays where a `3.5"` 4×4 post already occupies the king stud role. | Tracked interior 4×4 bay post faces in `post-frame` mode, skipped redundant king studs beside 4×4 posts, and trimmed jack/filler studs to fit the exact clearance between each RO and the adjacent 4×4 face (`construction-stack.js`). |
| 5 | **Masonite #27600 exterior door header sat 2" below the `84"` laser line** | Door RO is `34" × 82"` (`sillY: 0`), placing its casing/header at `82"` instead of aligned with the `84"` red laser datum like all 8 porch windows and `My Porch (Legacy Ref)`. | Added `alignHeaderToLaser: true` on the Masonite #27600 opening across `profiles-projects.js`, `index.html`, `multi-room.js`, `construction-stack.js`, and `elevation-export.js` so its top casing and double flat 2×4 header sit dead-level at `84"` while preserving the `34"×82"` RO spec. |

> **Verified Untouched:** `My Porch (Legacy Ref)` (`porch-default`) had **zero** code or geometry modifications and still loads identically with its bespoke framing, 84" red laser, and legacy Cut List.

---

## 2. UI/UX Clutter & Redundancy Audit

No user-facing controls were silently removed in v37; the following concrete friction points are documented for approval in **v38**:

1. **Bottom Viewport Toolbar (`#bottom-bar`) Crowding (Especially on Mobile `390×844`):**
   - In `🏗️ Build / MEP` mode, `#bottom-bar` contains **16 interactive elements**: `↶`/`↷`/`🔒` (`#hist-lock-group`), 7 individual camera buttons (`3/4 Hero`, `Toward House`, `Inside Out`, `Main Wall`, `Door Wall`, `Smaller Wall`, `Top-Down Plan`), `📷 Views`, `📏 Measure`, `📋 Takeoff & Spec`, 4-button Stage Bar (`🪵`/`📐`/`🩻`/`🏠`), Lighting Mood `<select>`, and `Hide Back Wall (Z)`.
   - On desktop this wraps cleanly, but on `390×844` mobile in Build/MEP mode it wraps into **4 rows (~150–170 px tall)**, eating ~20% of the vertical 3D canvas.
   - **Recommendation:** Collapse the 7 fixed camera preset buttons into a single compact **`🎥 Camera ▾`** popover (or merge them right inside the existing **`📷 Views`** popover alongside Saved Camera Bookmarks!). That cuts `#bottom-bar` on mobile down to **2 crisp rows** and reclaims ~75 px of 3D viewport height.
2. **Duplicate Action Buttons Across Panels:**
   - **Undo / Redo** appears in **3 places**: `#bottom-bar` (`↶`/`↷`), `#furn-inspector` (`Undo`/`Redo`), and `Furnish → Layouts & History` (`Undo`/`Redo`). Now that the global viewport `↶`/`↷` buttons undo/redo ALL project edits, the duplicate buttons inside `#furn-inspector` can be removed in v38 to make the mobile inspector ~36 px shorter.
   - **`📋 Takeoff`** appears in both `#bottom-bar` and `Room / Structure` header; **`📐 Blueprint`** appears in both `Projects` tab and `Room / Structure` header. Consolidating to one clear toolbar or header strip reduces visual noise.
   - **Saved Layouts (`Furnish → Layouts & History`)** overlaps heavily with **Projects → Clone Project** (most users expect multiple design variants to live in `Projects`, not a second localStorage-only `Layouts` list that doesn't sync to Cloudflare KV!).
3. **Hardcoded Porch Orientation Hint on Custom Rooms:**
   - The top-right HUD pill (`Facing House (-Z): Door Wall RIGHT (+X) • Smaller Wall LEFT (-X)`) is static HTML in `index.html` and still says `"Door Wall RIGHT • Smaller Wall LEFT"` even when editing a `Primary Bath`, `Kitchen`, or `Living Room`.
   - **Recommendation:** Dynamically update that hint on Custom rooms to a concise 1-line helper (e.g., `Drag to orbit • Tap object or window to edit • Ctrl+Z to undo`) and collapse it to a `?` help icon on mobile (`<= 760px`) to free another ~60 px at top-right.
4. **Sidebar Tab Scroll/Wrap on Mobile:**
   - In `🏗️ Build / MEP` mode, 6 tabs (`Projects`, `Structure`, `Furnish`, `Electric`, `Plumbing`, `AI Studio`) sit in one narrow 295 px sidebar row, squeezing labels tightly. Grouping `Electric` + `Plumbing` under a single **`MEP`** tab (with a 2-pill toggle inside) or using clean icon+short-label tabs will give mobile much cleaner touch targets.

---

## 3. Codebase Health & Technical Debt

| Area | Measured Finding | Risk Level | Recommended Action (v38) |
|---|---|---|---|
| **Monolithic `index.html`** | **4,014 lines (206 KB)**: 626 lines inline CSS + ~3,100 lines inline JS mixing Three.js boot, Legacy Porch geometry, AND Custom Room single-room geometry. | Medium | Extract CSS to `styles.css` and extract single-room custom builder into `custom-room-renderer.js` (or unify with `multi-room.js` so openings/windows aren't duplicated in TWO separate builders!). |
| **Duplicated Opening Rendering (`index.html` vs. `multi-room.js`)** | Single-room custom openings (`index.html` L3220–3330) and multi-room openings (`multi-room.js` L660–755) duplicate the exact same window/door/French-door/pocket-door Three.js mesh code. Every new style (like 9-pane French or full-lite door) must be edited in two places. | High (drift bug magnet) | Route single-room custom rooms through a shared `buildOpeningMesh()` helper (or treat single-room as a 1-room suite in `multi-room.js`). |
| **Three.js GPU Memory Disposal Gaps** | `electrical-engine.js` creates **22 `Mesh*Material`s** with **`0` `.dispose()` calls** across rebuilds; `finish-library.js` `texCache` has no LRU eviction cap for uploaded custom swatches. | Medium (mobile Safari WebGL crashes on long sessions) | Add geometry/material disposal helper in `electrical-engine.js` `rebuildAll()` and add a 40-entry LRU cap with `.dispose()` to `finish-library.js` `texCache`. |
| **Cloudflare KV Profile Payload Bloat** | Custom swatches (`wallSwatch`, `floorSwatch`, `countertopSwatch`, `showerTileSwatch`, `rugSwatch`) and v35 `referencePhoto` base64 JPEGs (~40–90 KB each) are stored inline inside `profiles/<userId>.json`. 15–20 photo items + swatches across projects can push a profile JSON to **2–3 MB** (slow saves on mobile LTE). | Medium–High | Move uploaded swatches & `referencePhoto` blobs to dedicated KV keys (`asset:<userId>:<hash>`) with lazy client caching — matching v26's clean `render:*` KV pattern! |
| **Dead / Legacy Auth & Netlify Files** | `profiles-projects.js` still carries ~250 lines of unused pre-v20 invite/passcode modal code (`openProfileModal`, `openJoinWelcomeModal`, `copyPrivateInviteLink`, `getSavedAuth`) superseded by `auth-ui.js`. Repo also still contains the unused `netlify/` directory and 4 legacy `/.netlify/functions/*` route aliases in `worker.js`. | Low (clutter) | Remove dead pre-v20 modal code from `profiles-projects.js` and archive/delete unused `netlify/functions/` once confirmed unneeded (keep `netlify.toml` `ignore = "exit 0"` safety guard!). |
| **Worker Deploy Script Sync** | `worker.js` in Git (`92.8 KB`) has minor formatting/comment drift vs. the live Worker script (`89.4 KB`, functionally identical). | Low | Sync local `worker.js` directly as the single source of truth on the next Worker-code deploy. |

---

## 4. Bugs, Edge Cases & Polish Caught During Audit

1. **Fixed in v37 — `#hist-lock-group` Pointer Occlusion:** During v37 browser verification, real mouse clicks on `↶`, `↷`, and `🔒` passed through to `<canvas>` because `#bottom-bar` sets `pointer-events: none` and `#hist-lock-group` initially lacked `pointer-events: auto`. Fixed immediately in `index.html`.
2. **Undo Snapshot Cost on Heavy Photo Projects:** `history-manager.js` deep-clones `items[]` (including any inline `referencePhoto` base64 strings) into up to 40 in-memory snapshots. On a room with 10+ photo items, 40 snapshots could hold ~25 MB of JS strings in RAM. Moving `referencePhoto` to hash-keyed blob references (see §3) automatically eliminates this memory multiplier too.
3. **Slider Input Undo Granularity:** Color pickers (`oninput`) update live 3D materials smoothly and commit cleanly on `onchange`; however, if a user clicks a color picker and dismisses it without firing `onchange` on certain mobile browsers, the undo step may wait until the next edit.
4. **Legacy Furniture Copy Coordinate Clamping:** `📥 Copy Furniture From Legacy Porch` works cleanly because `My Porch 2.0` has identical `161.5" × 141.75"` clear bounds, though if a user later adds an adjacent room or shrinks `My Porch 2.0`, `Planner.reclampAll()` should run immediately after copy (already triggered on next room edit; easy 1-line polish in v38).

---

## 5. Prioritized Recommendations for `v38`

### 🔴 Fix First (High Impact, Low Risk)
1. **Unify Single-Room & Multi-Room Opening Builder:** Deduplicate `index.html` vs. `multi-room.js` window/door mesh generation into one shared helper so future opening types never drift.
2. **Fix GPU Memory Disposal in `electrical-engine.js` & Cap `finish-library.js` `texCache`:** Prevents WebGL context loss on iPhone Safari during long design sessions.
3. **Offload Inline Base64 Swatches & `referencePhoto`s to Dedicated KV Asset Keys:** Keeps `profiles/<userId>.json` tiny (<100 KB) for instant cloud saves and lightweight Undo/Redo snapshots.

### 🧹 Remove / Simplify (Pending Your Approval)
1. **Consolidate Camera Presets into `📷 Views` Popover:** Cuts mobile `#bottom-bar` from 4 rows down to 2 clean rows.
2. **Remove Duplicate Undo/Redo Buttons inside `#furn-inspector`:** Rely on the single always-accessible toolbar `↶`/`↷` group (+ `Ctrl+Z`/`Ctrl+Y`).
3. **Update Top-Right HUD Hint Dynamically & Collapse to `?` on Mobile:** Fixes stale `"Door Wall / Smaller Wall"` text on non-porch custom rooms.
4. **Delete Dead Pre-v20 Auth Code in `profiles-projects.js` & Legacy `netlify/functions/` Folder:** Cuts ~300+ lines of dead code while keeping `netlify.toml` (`ignore = "exit 0"`).

### ✨ High-Impact UX Wins
1. **Extract `styles.css` from `index.html`:** Brings `index.html` down from 4,014 lines and makes UI iteration much faster.
2. **Optional 3D Screenshot Attachment on `💬 Feedback` Reports:** Lets users attach a compressed view of whatever issue they hit straight into your Admin Feedback Inbox.
3. **Eye-Level First-Person Walkthrough Mode:** Let homeowners walk smoothly through doorways and pocket doors at `64"` eye height across `My Porch 2.0` + connected rooms.

---

## 6. `v38` Completion Status
All **Fix First** and **Remove / Simplify** items above were completed and verified in `v38`:
- ✅ **Unified Opening Builder (`opening-builder.js`):** Consolidated single-room (`index.html`) and multi-room (`multi-room.js`) window/door/French-door/pocket-door mesh builders.
- ✅ **WebGL Memory Disposal & Texture LRU (`electrical-engine.js`, `finish-library.js`, `index.html`):** Added recursive geometry/material disposal on rebuild/project switch and a 48-entry LRU eviction cap on `texCache`.
- ✅ **KV Image Asset Offload (`worker.js`, `asset-store.js`, `profiles-projects.js`, `ai-studio.js`):** Added authenticated `POST/GET/DELETE /api/assets` endpoints (`asset:<userId>:<assetId>`, content-addressed SHA-256) with automatic legacy inline-blob migration on save and transparent resolution into `v25` Concept Render.
- ✅ **Desktop & Mobile Declutter (`camera-bookmarks.js`, `index.html`, `placement-engine.js`):** Consolidated the 7 camera presets into `📷 Views` (mobile `#bottom-bar` now fits in 2 clean rows at `390×844`), removed duplicate `#furn-inspector` Undo/Redo buttons, made the top-right HUD hint room-aware and collapsible behind `?` on mobile, and fixed `Ctrl+Z` triggering the `Z` back-wall toggle.
- ✅ **Dead Code & Repo Cleanup (`profiles-projects.js`, `netlify/`, `netlify.toml`, `sw.js`):** Removed ~390 lines of dead pre-v20 auth modal code, deleted the unused `netlify/` functions folder while preserving `netlify.toml` (`ignore = "exit 0"`), and bumped `sw.js` to `timms-vision-v39`.
