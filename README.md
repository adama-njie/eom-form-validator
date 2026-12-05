# Eday Observation Validator

Offline data-quality checks for Eday exports used in The Gambia election observation workflow. The validator reads one original `.xlsx` at a time in the browser, identifies the form by its headers, and produces a flagged-row list you can filter and export as a CSV. It never uploads or changes the workbook, and it does not store results after the page closes.

## Use it online

**https://adama-njie.github.io/eom-form-validator/**

The page is served as static files and runs entirely in your browser: the workbook you select is never uploaded. After the first visit the browser can serve it from cache, so it keeps working offline.

## Run on Windows

1. Extract the `eom-form-validator` folder. Keep all subfolders with `index.html`.
2. Open `index.html` in a current version of Edge or Chrome (or another browser supporting `DecompressionStream('deflate-raw')`). No install, sign-in, internet connection or local server is needed.
3. Select an original Eday Form A, B, C, D or Campaign Report workbook. Use the Excel row number to find the original entry, and the Team Number column to identify whom to follow up with. Search by team number or export it with the flags. The checker reads A.1 using the A.0 team type on Forms A–D, and reads the LTO team on Campaign Reports. Missing values show as “Not recorded”; inconsistent entries show as “Verify”. Download the filtered flags to track follow-up status and notes in Excel.

## Source layout

```text
eom-form-validator/
├── index.html              Page markup and script loading order
├── assets/
│   ├── styles.css          Layout, color and responsive styles
│   ├── xlsx-reader.js      Browser-only ZIP and Excel parsing
│   ├── validation.js      Form identification, field checks and IEC matching
│   └── app.js             File selection, filtering, paging and CSV export
├── data/
│   └── iec-2026.js         Public IEC station reference used offline
├── tests/
│   └── validation.test.cjs  Synthetic validation tests (no observer records)
├── .gitignore             Keeps local workbooks and CSVs out of Git
├── .nojekyll              Serves static files as-is on GitHub Pages
└── README.md
```

## What each form checks

- **A — Opening:** visit times, opening-delay follow-ups, staff and registration counts, and station identity.
- **B — Voting:** visit times, voter counts and order, staff counts, follow-ups, duplicates, and station identity. A departure count (I.2) below the arrival count (D.2) is an error, since the cumulative total cannot fall; equal arrival and departure turnout is allowed. A count over the voter list (D.1) is an error; a count exactly equal to the list is a review flag, because the treatment of duty-certificate voters (D.3) may need confirmation. Both comparisons apply to D.2 and I.2.
- **C — Closing and counting:** visit and counting time windows, queue and closing follow-ups, and station identity. Possible midnight crossings are review items.
- **D — Collation:** collating-centre details, visit weekdays and times, selected follow-ups and count/rating fields. No polling-stream check applies.
- **Campaign Report:** event dates and times, percentages, speaker counts and conditional responses. No polling-stream check applies.

The visit length setting applies only to A and B. The optional polling window applies only to B. A flag is a prompt to verify an entry, not a finding of election misconduct.

## IEC reference maintenance

The snapshot comes from the IEC publication [Total Number of Registered Voters Per Polling Station 2026](https://iec.gm/ova_doc/total-number-of-registered-voters-per-polling-station-2026/). Each reference row is `[streamId, region, constituency, pollingStationName, registeredCount]`. IDs are strings: keep leading zeros and never pad an observer entry to guess a match. The snapshot contains 1,773 unique streams and 1,146,474 registered voters in total. It is not refreshed automatically. For a new edition, replace the snapshot with a verified roster, confirm unique IDs and reconcile its totals with the publication, then update the source label and test expectations.

## Test or publish later

- To run the synthetic checks with a current Node.js release: `node --test tests/validation.test.cjs`.
- For GitHub Pages, commit the project contents (not the outer ZIP), then select **Settings → Pages → Deploy from a branch** and select your chosen branch and its root. Keep `index.html` at the root.
- Do not commit observer workbooks or exported follow-up reports. Check the staged file list before pushing. Git ignore patterns are a safeguard, not a privacy guarantee. Only the public IEC station data is included.
