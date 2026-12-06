# Update 2 - "Fresh start" for machines, technicians and reworks

Files in this zip (upload on top of version 3, keep the `data` folder structure):
`app.js` (new menu entry), `fleet.js` (more base names), `fresh.js` (NEW), `data/fresh-machines.json` (NEW).
After uploading: Ctrl+F5 (phones: close the app fully / clear site data once).

## How to run it
1. Menu ⋮ (top right) -> **Fresh start (reset machines)…**
2. Read the three steps in the dialog. Untick what you want to keep. The table shows every machine, its base, its position and notes to check.
3. Optional: type your service technicians, one per line (`Name, e-mail`).
4. Type **RESET** -> button **Backup, delete & re-import**.
   A backup file `xelom-backup-before-fresh-start-….json` downloads FIRST and contains everything that is deleted (markers incl. rework lists, planner blocks, fleet items). Keep it.

## What it deletes
- machine markers on the map incl. their info, locations, rework lists
- technician (van) markers; the planner technician list is replaced by what you type
- ALL planner blocks (reworks, repairs, service, holiday, hotline)
- fleet lists and configurations in the app
- charger markers created by the earlier import (other charger markers only if you tick the box)
- machine lists stored inside client (ski area) markers

Kept: the client (ski area) markers themselves, warehouse markers, stock quantities, notifications, settings.
If clients have their own contact data, nothing of it is changed.

## What it creates
- 34 machines with year, size, base, client name and status, 40 blades, 33 tillers, 11 tracks, 48 chargers and 33 configurations - blades, tillers, tracks and chargers WITHOUT the old locations.
- A map marker for each machine: GPS position from your position list (22 machines); otherwise the depot marker named like the base (e.g. a Warehouse marker called "TA Agostini"), otherwise an online lookup marked "verify".
- Base = last column of your list: TA Agostini / TA Agostini - Show Room -> Bozen; TA Schattdorf -> Switzerland; TA Sunne -> Sunne; the others keep their name (Copernico, Landgraaf, Amneville, Georgien, Boliden, TA China).

## Things you must check (also listed in machines_new_start_review.xlsx)
1. **11 positions look wrong.** The position list shows coordinates that are not in the labelled country, e.g. Landgraaf (NL) at 46.47, 11.31 (South Tyrol), Skistar Hammarbybacken (SE) in Switzerland, Skistar Hemsedal (NO) in South Tyrol, Demos SCHWEIZ (CH) in Sweden, XELOM at 60.85, 8.49 (Norway - the same spot as Hemsedal). Probably the position of the GPS tracker or the list columns are mixed up. They are imported as given and flagged "check".
2. **7 positions are old** (last update 2025-02 to 2026-05): 127348674, 676, 677, 678, 682, 683, 684.
3. **12 machines have no entry in the position list**; they are placed at their base. Copernico (3 machines: 697, 698 and the base of 690) and TA China (705) cannot be found automatically: create a Warehouse marker named "Copernico" / "TA China" and run Fresh start again, or drag the machine by hand (Unlock to drag).
4. 127348672 has no size in your list.
5. Client for machines without a position-list entry is left empty (the old "location" columns were dropped as you said they are outdated).
6. I did not touch the real SharePoint list or Power Automate.
