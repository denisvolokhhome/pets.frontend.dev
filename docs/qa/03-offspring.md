# 03 — Offspring

**Persona:** Ellie (breeder), **Browser A**, signed in.
**Prerequisite:** document 02 (two breedings exist).

## A. Add a litter from the breeding page

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| 1 | Breedings → open **Spring 2026 Goldens — Maple x Cooper** → **+ Add Offspring**. | Compact "Add Offspring" dialog. The breed (*Golden Retriever*) is shown read-only under the title. Sections **Basics** (name, gender + date of birth side by side, color), **Listing** (price + status side by side, **Visible to pet seekers**), **Photos**, **About**; on desktop in two columns. **Date of birth** starts on today. **Suggest** next to Name is disabled with "Choose a gender below to get name ideas." until a gender is picked; **Save offspring** is disabled until gender is set. Esc or × closes it. | |
| 1a | Pick **Female**, click **Suggest** a few times; then pick **Male** and click it again. | Each click fills a new name: girl names for Female, boy names for Male, now and then a double name ("Rosie Mae", "Billy Joe"). Clear the name before step 2. | |
| 2 | Add **Sunny**: born `07/20/2026`, **Male**, status Available, price `2500`, color `Light gold`, description `Playful and well socialized.` Save. | Toast "Offspring added successfully". | |
| 3 | Add **Honey**: `07/20/2026`, Female, **Reserved**, `2800`, `Dark gold`. | Same. | |
| 4 | Add **Biscuit**: `07/20/2026`, Male, Available, `2500`, `Cream`. Under **Photos** click **Add photos** and pick `offspring-biscuit.jpg` and `offspring-honey.jpg`. | The first photo shows large (full width) labelled **Main photo**, the second as a thumbnail below it, counter **2/5**; ☆ on the thumbnail makes it Main, × removes one. On a phone the empty uploader shows **Take photo** (opens the camera) and **Gallery**; after each shot **Take another** stays until 5/5. After Save: toast "Offspring added successfully"; Biscuit's page shows `offspring-biscuit.jpg` as the main photo. | |
| 4a | Open **Add Offspring** again, click **Add photos** and select 6 images. | Only 5 are kept and the uploader says how many were skipped; the **Add** tile (on a phone **Take another** / **Gallery**) disappears at 5/5. Cancel. | |
| 5 | Look at the Offspring table on the breeding page. | 3 rows: **name is a link**, gender with icon, Born `Jul 20, 2026` (**not Jul 19**), Status badge (Available green / Reserved amber), Price `$2,500`. | |

## B. Photos & publishing

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| 6 | Click **Sunny**. | Breeder view of Sunny: title **Sunny** (large, bold), header actions **Publish · Edit · Convert to Pet · Delete**. Visibility badge **Unpublished** (small grey pill, not full-width). | |
| 7 | **Edit** → add photos `offspring-sunny.jpg` and `offspring-cocoa.webp` → **Save**. | Compact "Edit Offspring" dialog: breeding, gender, birth date and age as small read-only chips, then **Basics** (Name has no **Suggest** button here: name ideas are only for new offspring), **Photos** (same uploader as Add Offspring; stored photos can be made main with ☆, rotated with ⟳, deleted with × after a confirmation), **Details**. After Save: toast "Offspring updated successfully". Main photo + 2 thumbnails + **View Gallery (2)**. | |
| 8 | Click **Publish**. | Toast "Published — Offspring is now visible to pet seekers." Badge turns green **Published**; the button becomes **Unpublish**. | |
| 9 | Check **Engagement**. | Favorites `0` and Conversations `0` (both show a number). | |
| 10 | Check **Record Information**. | Created / Last Updated dates and **Offspring ID** (visible to the breeder only). | |
| 11 | Publish **Honey** the same way (add `offspring-honey.jpg` first) and **Biscuit** (already has photos). | Same as steps 7–8. | |
| 12 | For the **Hazel x Bentley** breeding add **Shadow** (Male, `08/30/2026`, Available, `1800`, Black, photo `offspring-shadow.jpg` added right in the Add Offspring dialog) and **Cocoa** (Female, `08/30/2026`, Available, `1900`, Chocolate, photo `offspring-cocoa.webp`). Publish both. | Same as above. | |

## C. Offsprings list

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| 13 | Open **Offsprings** (left menu). | Table with all 5: photo, Name + "♀ Female · Golden Retriever · Dark gold", Status, Born + age (`10 weeks`), Price, Parents (`Maple × Cooper`, "Breeding #N" link), Activity (♡ and 💬 counts), Actions (Edit, Documents, Delete). **No sideways scrolling.** | |
| 14 | Hover a long Parents value (Hazel × Bentley Sir…). | Full text in a tooltip; the cell shows "…". | |
| 15 | Click **Filters** → Status **Reserved**. | Only Honey. Clear the filter. | |
| 16 | Click an offspring's **Delete** (trash) then **Cancel** in the dialog. | In-app dialog "Delete offspring?" with **Cancel** focused; Cancel keeps the row. | |
| 17 | Open **Genealogy** again. | Each family now shows "3 offsprings" / "2 offsprings". | |

## D. Weight log (weigh the whole litter)

Uses the **Spring 2026 Goldens — Maple x Cooper** litter (Sunny, Honey, Biscuit).

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| W1 | Breeding page → Offspring section → **Weight log**. | Page **Weight log** with the litter name under the title and the same back button as other pages. Card **Weigh the litter**: **Weighed at** (now), unit **g · kg · oz · lb** with **lb** selected on first use, one row per puppy (Sold/Archived hidden behind **Show sold and archived (N)**). History says "No weighings yet". | |
| W1a | Switch the unit to **g** (steps W2–W6 use grams). | **g** is selected and stays selected after a reload. | |
| W2 | Set **Weighed at** to yesterday, then type `450` for Sunny, press **Enter**, type `430`, **Enter**, type `410`, **Enter**. | Enter jumps to the next puppy; on a phone the keypad is numeric with a **Next** key. On the last puppy Enter saves. Toast "Weighing saved — 3 weighed." Rows show the new weight with **Yesterday**; History has one weighing. | |
| W3 | Leave **Weighed at** as now, type `480`, `425`, `440` → **Save weighing**. | While typing, each row shows a dashed change chip "vs last": Sunny **↗ +30 g +6.7%** green, Honey **↘ −5 g −1.2%** red. After saving the chips turn solid with "just saved"; the toast says "1 lost weight since last time". | |
| W4 | Click **Sunny**'s name. | Dialog (bottom sheet on a phone) with a line chart and the list of entries, newest first, each with its change. | |
| W5 | ✎ on the newest entry → change to `485`, note `weighed again` → **Save**. | The entry and its change update in place (+35 g). **Delete** in the same dialog asks for confirmation and removes the entry; the next entry's change is recalculated. | |
| W6 | In History, 🕑 on a weighing → change the time → **Save**; 🗑 on a weighing → confirm. | Time change recalculates the changes; delete removes all entries of that weighing. | |
| W7 | Switch the unit to **oz**, reload. | Weights and changes show in ounces, the choice is remembered; `16,5` (decimal comma) is accepted. `200` with **kg** shows "Too heavy: check the unit" and nothing is saved. | |
| W8 | Open **Sunny**'s offspring page. | Card **Weight**: latest weight, its change, a small chart and a **Weight log** button that opens the log with Sunny's history. | |

## Guidance when a breeder has nothing to add offspring to

Use a brand-new breeder account (no location, pets or breedings).

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| G1 | Offsprings → **Add Offspring**. | Dialog **Add your pets first** ("…a breeding needs a male and a female parent…"), buttons **Not now** / **Add pets**. **Not now** closes it and stays on the page. | |
| G2 | **Add Offspring** → **Add pets**. | Pets page. With no location: dialog **Add a breeding location first** → **Add location** opens Settings → Locations with the add form already open. The Pets empty state says "Pets are kept at a breeding location…" with an **Add a location** button. | |
| G3 | Add a location, then a male and a female pet. Offsprings → **Add Offspring**. | Dialog **Create a breeding first** ("Offspring belong to a breeding (a litter)…"), buttons **Not now** / **Create breeding**. | |
| G4 | **Create breeding**. | Breedings page with **Quick Breeding** already open. | |
| G5 | Pick both parents → **Create Breeding**. | Lands on the new breeding's page with the **Add Offspring** form already open. Refreshing the page does **not** reopen it. | |
| G6 | Back on Offsprings → **Add Offspring**. | The form opens directly; the Breeding dropdown lists the new breeding (voided breedings are never listed). | |

## Visibility to pet seekers

| # | Action | Expected result | Pass |
|---|--------|-----------------|------|
| V1 | On a breeding page click **Add Offspring**. | The form has **Visible to pet seekers**, ticked by default. Saving shows "Offspring added — Pet seekers can now see it…". Unticked: "…hidden from pet seekers until you publish it." | |
| V2 | Look at the breeding's offspring table. | A **Visibility** column shows **Public** / **Hidden** with **Hide** / **Publish**. When any are hidden, a hint above the table says how many. **Publish** flips it and the puppy appears on the map's Offspring view. | |
| V3 | Open the **Dashboard**. | A card says how many offspring pet seekers can see and how many are hidden ("Review hidden"); with none at all it offers **Add offspring**. Quick actions include **Add Offspring**. | |
| V4 | Open **Setup guide**. | Five steps: name, location, a male and a female pet, a breeding, offspring made visible. Each unfinished step takes you to the right page. | |

