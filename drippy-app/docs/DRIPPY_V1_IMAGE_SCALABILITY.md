# Home image scalability

Base a5775f7, local production builds, isolated headless Chromium at 390 × 844. One run per size per build, in ascending order. These are observations, not a device performance guarantee. The 100-row run includes cold startup. The final timestamp tie-break fix does not affect the benchmark's unique timestamps.

## Baseline storage and decoding

Each new context used generated textured JPEGs (seeded pixel noise) encoded as data URLs, with unique fragment suffixes. Images were 240 × 320, 420 × 560, 900 × 1200 and 3024 × 4032 at JPEG qualities .66, .69, .80 and .80. Encoded lengths were 47, 147, 794 and 8,910 KB. Every fifth ID used the second size, every 25th the third, and ID 100 and multiples of 200 used phone resolution. This simulates a long tail of large legacy images. The four repeated payloads can benefit from browser caching. These were not user photographs. Current Add generally resizes to a 1200-pixel maximum.

| Garments | Image strings MB | Metadata ms | Full ms | JSON export core ms | Restore core ms | Decode ms, smallest to largest |
|---:|---:|---:|---:|---:|---:|---|
|100|17|3|45|57|62|3 / 4 / 19 / 189|
|300|44|14|136|166|191|2 / 5 / 22 / 200|
|500|71|18|224|269|275|2 / 4 / 18 / 171|
|1000|141|45|463|590|673|3 / 5 / 15 / 170|
|2000|275|64|924|1152|1306|3 / 4 / 19 / 189|

Native IndexedDB getAll against separate matched stores isolates transfer from DOM work. The metadata control omitted imageUrl. Core export includes full read and JSON.stringify. Core restore includes JSON.parse and adding all rows to a fresh synthetic store. These controls exclude UI, validation, indexes and disk download. Decode used Image.decode separately. MB means decimal encoded string size, not browser quota usage.

## Home before → after

| Garments | First card ms | First visible decoded photo ms | Full count observed ms | JS heap MB | Heap after 96 cards MB | Tops ms | Search ms | Scroll p95 ms |
|---:|---|---|---|---|---|---|---|---|
|100|628 → 277|1059 → 978|1066 → 985|35 → 36|45 → 22|112 → 95|26 → 24|19 → 20|
|300|328 → 201|412 → 371|428 → 380|54 → 12|63 → 14|149 → 109|29 → 23|19 → 21|
|500|491 → 164|599 → 320|615 → 410|81 → 12|90 → 14|151 → 80|28 → 27|19 → 21|
|1000|968 → 356|1404 → 961|1412 → 1201|160 → 36|169 → 22|111 → 89|25 → 50|19 → 23|
|2000|1569 → 303|1969 → 835|1977 → 1691|293 → 36|303 → 22|181 → 74|29 → 29|23 → 23|

Navigation-relative timings use the first article with layout, then scroll into view and await JPEG decode, then wait for the full wardrobe count. The latter is an upper bound because the checks are sequential. Card readiness includes React and browser layout. It does not measure isolated React CPU time. Filter and search include Playwright interaction through count or matching article. Heap uses Chromium precise usedJSHeapSize after forced GC, before filtering and after three Show more actions and 30 animation frames of 180px upward scrolling. Frame intervals include scheduling. Heap excludes native decode surfaces and GPU allocations. Search and scroll did not consistently improve.

## Architecture decision

- **A. Keep embedded originals.** Existing single-record writes, full fidelity, IDs, backups and recovery paths stay intact. The 2,000-row full read cost about 14 times the metadata control. Home now drops images in batches of 32 inside one explicit read transaction. It still transfers every record and can briefly delay writes. The six newest pieces can render from the existing createdAt index above 64 records while the scan runs. Searches, counts and recommendations wait for the complete snapshot.
- **B. Separate originals by ID.** Would reduce metadata read traffic and avoid rewriting photos during favorite changes. Requires atomic multi-store writes/deletes, old-record fallback, backup joins, restore changes and interrupted-copy recovery. Coexisting originals during verification need extra quota. No measured write-speed claim.
- **C. Originals plus thumbnails.** Could reduce full-resolution decode and scrolling costs at the expense of encoding time, additional quota, cache invalidation, preview quality loss and regeneration after failure. Preserve original quality for editing and export. No consistent scrolling bottleneck justified that complexity here.

The selected approach changes no schema or persisted representation. No migration, new object URLs, data conversion or rollback step. Home reads original records for editing. Grid photos subscribe near the viewport and unmount offscreen. Shared outfit photos resolve by garment ID when the projection has no image. Missing or undecodable photos show a neutral placeholder. A large single image or 32 consecutive large records can still be expensive. Planner, Style Lab, Settings audit and backup can still read full records. The next decision should use measured low-memory device performance and quota headroom before splitting storage.

## Production Settings round trips

Timed Download backup through Playwright download completion, then file selection through preview, explicit confirmation and reload navigation. Checked the restored count in Settings. The UI path includes browser file handling and concurrent Settings activity. It was unchanged by this milestone.

|Garments|Export ms|Preview ms|Restore including preview ms|
|---:|---:|---:|---:|
|100|500|839|987|
|300|1217|1368|1707|
|500|2001|1910|2399|
|1000|3845|3592|4460|
|2000|10863|9369|11282|

## Verification

npm test passed 136 tests in 15 files. npm run lint, npx tsc --noEmit --incremental false and npm run build passed. Production Chromium passed 39 Playwright tests across 360 × 800, 390 × 844 and 1440 × 900. The 2,000-row fake-indexeddb test exposed a timestamp tie ordering regression, corrected by sorting equal timestamps by descending primary key. The test compares the projection against the original query and verifies all original records. Browser checks cover image identity after editing, offscreen unmount, corrupt image fallback, search across batches, intake retries, deletion, saved looks, Planner, recommendations and backup confirmation. Large UI round trips verified counts, not byte comparisons of all downloaded files.
