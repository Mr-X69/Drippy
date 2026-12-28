# Cross-screen data access

Base d3e36a2 on feat/drippy-v1-cross-screen-data. The IndexedDB schema, original photo strings, IDs, references, v1 JSON shape and scoring rules are unchanged.

## Consumer map

| Consumer | Data actually required | Access now |
|---|---|---|
| Home | All metadata, recent preview and displayed photos | Existing 32-row scan, newest-first order and six-piece preview. Edit requests the original by ID. |
| Style Lab | All metadata, rendered outfit photos | Primary-key ordered projection replaces a retained full-table live query. |
| Planner | Assignment status and displayed pieces | One transaction reads slots and only distinct role IDs. Empty plans issue no garment reads. The picker reads category keys only while open and loads matching rows in groups of 32. Gym and laundry filters remain. |
| Weekly curation and engine | All candidate metadata, no photos | Same ordered projection in the existing write transaction. ID and role checks still run before assignment. The engine itself performs no database reads. |
| Saved Looks | Outfit summaries, originals for expanded details | Standalone library already bulk-reads just opened IDs. Embedded library reuses studio metadata. Closed cards skip garment resolution. Reuse validates current IDs in its transaction. |
| Settings | Counts, names, audit classification | Inspect original URLs for legacy identification and duplicates before discarding them. No repeat audit on city changes or ignored inventory return after sample insertion. Display 50 genuine items at a time. |
| Add and Edit | Intake images or one original | Existing writes and AI retry state unchanged. Never feed projected rows to the editor. |
| Backup and restore | All originals and related records | Download assembles Blob parts inside one read transaction. Full v1 validation, confirmation and transactional replacement remain. Controls expose progress and prevent concurrent actions. |

The shared photo component uses one active Dexie subscription per ID for projected records and releases it with the last consumer. Supplied originals are used directly. The grid subscribes near the viewport. ID lookups for display can still follow a metadata scan. IndexedDB reads whole records when non-indexed fields are needed. The projection limits retention, not the bytes transferred during a complete scan. Settings must inspect URLs to avoid misclassifying older samples. Existing full-record helper APIs still return originals by default.

## Measurements

Isolated production Chromium at 390 × 844, local requests only, one run per size per build. Reused the [synthetic JPEG distribution](DRIPPY_V1_IMAGE_SCALABILITY.md) with approximately 71, 141 and 275 MB of encoded photos. Screen measurements are retained JS heap after explicit GC, 4.5 seconds after route navigation for Planner and Style Lab, and after audit count for Settings. Empty plan, no saved looks. Backup values are elapsed milliseconds and maximum observed JS heap MB during each phase, sampled via Chromium Performance.getMetrics every 75 ms. Samples can miss short allocations or blocked periods and exclude native Blob, image and filesystem memory. Preview includes file selection and validation. Restore runs from the confirmed action through reload navigation and the restored count was checked separately.

| Retained JS heap MB | Before | After |
|---|---:|---:|
| Planner 2,000 | 281 | 6 |
| Style Lab 2,000 | 282 | 7 |
| Settings 500 | 78 | 7 |
| Settings 1,000 | 150 | 7 |
| Settings 2,000 | 285 | 8 |

| Size | Operation | ms before → after | Sampled heap MB before → after |
|---:|---|---:|---:|
|500|Export|1716 → 1783|220 → 55|
|500|Preview|1370 → 1358|222 → 77|
|500|Restore|447 → 445|260 → 103|
|1000|Export|3796 → 3618|432 → 54|
|1000|Preview|2931 → 2905|578 → 152|
|1000|Restore|866 → 841|396 → 169|
|2000|Export|10316 → 9600|834 → 92|
|2000|Preview|9604 → 9630|851 → 283|
|2000|Restore|1695 → 1881|601 → 315|

The strongest result is lower JS heap, not consistently lower latency. Preview and restore benefit from less retained Settings data and earlier export allocations. Both still require the full parsed backup. Browser quota, file size limits and native allocations remain constraints. A schema migration is not warranted by the retention results. Profile full-scan latency on a low-memory phone before considering a separate metadata store.

## Verification

npm test passed 140 tests in 16 files. npm run lint, npx tsc --noEmit --incremental false, npm run build and git diff --check passed. The production Chromium suite passed 39 tests in 35.9 seconds across 360 × 800, 390 × 844 and 1440 × 900. Synthetic databases only.

New checks cover zero garment fetches for empty plans, exact assignment and category keys, aliases, laundry, audit classification, unchanged Everyday and Creative output after stripping images, and Planner photo identity. A 2,002-record fake-indexeddb round trip compared every original field, image, look and slot with the legacy exporter. The large browser runs checked restored counts. Existing checks cover editing without image changes, Saved Looks, locks, cancellation, confirmation and rollback.
