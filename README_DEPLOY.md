# Xelom Fleet Manager - version 3 (full package)

## Upload (5 minutes)
1. Unzip `xelom-fleet-manager-v3.zip`.
2. GitHub repository -> **Add file -> Upload files** -> drag **everything** in (including the `data` folder) into the folder that holds the `index.html` you open. Same names are replaced.
   Keep your existing `manifest.json`, `sw.js` and `app-icon-black.png` - they are not part of this package and stay as they are.
3. Commit. Wait for GitHub Pages, then reload with **Ctrl+F5** (phone: close the app completely and reopen; if it still looks old, clear the site data once, because `sw.js` may cache old files).
4. These old files are no longer used and can be deleted: `planner-calendar.js`, `planner-gantt.js`.

## Firestore rules - required once
The app uses five new collections in addition to `markers` and `serviceTasks`:
`fleetItems`, `fleetConfigs`, `partStock`, `notifications`, `appSettings`.
If your rules only allow named collections, add these five (same rule as `markers`). Symptom if missing: the Fleet tab says "permission denied".
Security note (unchanged from before): the database has no login. Do not store sensitive data in notes.

## First use
1. **Fleet -> Import fleet data -> Preview -> Import.** Loads 166 items and 33 configurations from your configurator and places map markers.
   You can repeat the import at any time; existing items are matched by serial number and nothing is deleted. Choose "JSON file" to import a newer export (menu ⋮ -> Export fleet data).
2. **Clients -> Locations.** Depots (TA Agostini, TACH, TANO, Copernico) are not guessed. Enter each once: coordinates (`46.50, 11.35`) or a place name + **Find**. Easier: create a **Warehouse** or **Ski Area** marker on the map with exactly that name - it is picked up automatically. Client places are looked up on OpenStreetMap and flagged "verify". Then press **Place markers**.
3. **Stock:** set the quantities per warehouse with + / - or by clicking the number. "−" = part used: books one piece out and notifies everybody (bell icon). Optional: Settings -> notification webhook (Power Automate "When an HTTP request is received") to forward it to Teams or e-mail.
4. Planner: Settings (⋮ in the planner bar) for technicians and their e-mails.

## What changed
- New navigation: Map | Planner | Fleet | Clients | Stock (bottom bar on phones). Light / dark mode with your two xelom logos (dark mode shows the logo with the half-yellow X). The choice is remembered.
- Map: tools reduced to search, filter, layers and one "+" for adding markers. Marker icons are cropped, 90 % smaller files and scale smoothly with zoom. Zoom buttons bottom right.
- Marker position follows the location: machines and chargers that have a location are locked against accidental dragging. Changing the location in the marker's Location tab and pressing Save moves the marker to the new place (ski-area marker, saved location list or OpenStreetMap). "Unlock to drag" is available for manual corrections.
- Fleet: configurations table, lists per component type, configurator with the same compatibility rules as before (base, size, year, 300 kW rework, custom rules), item edit / scrap, re-runnable import with preview and data-issue report.
- Clients = ski areas: active while at least one machine or charger is there; former otherwise. Depots are listed separately under Locations.
- Stock: 267 articles (243 flagged as spare parts), warehouses South Tyrol / Switzerland / Sweden (editable in Settings), booking log, in-app notifications. Part numbers show the first 8 digits - always check for newer revisions and compatibility.
- Planner filters moved behind a "Filters" button, export and settings behind ⋯.

## Data issues found in your list (shown in the import preview)
- Blade 327348707 exists twice (350 and 320): only the first entry is imported.
- Machine 127348701 points to tiller 227486688, which is not in the tiller list: left empty.
- Tiller 227348683 is configured on two machines (127348676 and 127348678): kept on the first.
- Notes typed into serial fields (`327348672??`, `NO!`, `227348684 rulli nuovi`, `084402001 / 084302001`) are cleaned; the original text is kept on the item.

## Known limits
- Tested only against a simulated database and in a headless browser (desktop, tablet, phone; light and dark). Not tested against your real Firestore, real SharePoint or Teams.
- The Teams Shifts export columns are still unverified against Microsoft's current template (see update 1).
- OpenStreetMap place lookups are best-effort: names like "Boliden" or "Stelvio" can resolve to the wrong place. Check the entries marked "verify".
