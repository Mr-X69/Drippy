# Drippy V1 QA report

## Outfit recommendation engine V2

The baseline benchmark passed nine of thirteen cases before ranking changes. It exposed ignored dinner tags, formal outfits accepted with only formal shoes, no layer search for moderate rain, and pattern penalties lost at the bonus floor. The gym partial and conflicting-ID regressions further exercise the production validator.

| Synthetic wardrobe size | Baseline median | Revised median |
| --- | ---: | ---: |
| 30 | 3.07 ms | 1.70 ms |
| 150 | 5.95 ms | 2.90 ms |
| 600 | 7.22 ms | 2.69 ms |
| 1,500 | 6.48 ms | 4.07 ms |

Both runs used the same repeatable Creative fixture in cold rain, one warm-up and nine timed recommendations per size in local Vitest. Timings are synthetic observations from this machine. Each run restricted core pools to eight pieces per role. The revised search considers layers and accessories on up to six core finalists and can miss a better combination beyond those limits. Formality, fit and weather decisions depend on recorded garment evidence. Fashion ranking reflects comparative heuristics.

Verification passed with 126 Vitest cases, ESLint, non-incremental TypeScript, the production build, diff whitespace and 18 isolated Chromium cases split equally between desktop and 390 × 844 mobile. The browser tests switched from Everyday to Creative, locked a garment, and checked saved IDs and reload persistence. Planner used Creative for single-day regeneration and preserved existing lock and diversity behavior. Captures are in the ignored test-results folder as creative-outfit.png. Test wardrobes were synthetic and Gemini endpoints were intercepted in the recommendation scenario.

## Colour intelligence V2

- Passed 112 Vitest tests across 11 files, ESLint, non-incremental TypeScript, production build and Git whitespace checks.
- All 23 names and hex values match their expected families, neutral roles and temperature tendencies. All round-trip exactly through OKLCH. Reference cases include sRGB primaries, black, grey, white and circular hue wraparound.
- Production outfit tests cover analogous, monochromatic, complementary and split-complementary hues, saturation, neutral anchors, contrast, missing metadata and mode ranking.
- Passed 16 Playwright cases with isolated desktop and 390 × 844 mobile Chromium. Inspected both colour.png captures in test-results. Mocked uncertain White/Rust suggestions were corrected to Navy/Cream, then Cobalt/White after reload. IndexedDB retained the photo.
- No live Gemini calls. Colour recognition accuracy on real photos and live weekly generation remain unverified. Custom hex names are nearest-palette estimates.

## Verified on the resumed checkpoint

| Check | Result |
| --- | --- |
| Vitest | 85 passing tests across ten files |
| ESLint | Pass |
| TypeScript | Pass with incremental compilation disabled |
| Production build | Pass on Next.js 16.5.2 |
| npm audit | Zero advisories reported |
| Diff whitespace | Pass |
| Playwright production build | 14 passed, seven scenarios each on desktop and 390 × 844 mobile Chromium |

The fake IndexedDB suite checks startup preservation, deletion cascades, both planner write/delete orderings, stale saved-look writes, planner role mismatches, backup round trips, and restore rollback. The root layout test uses a React rendering harness. Browser coverage uses disposable contexts and synthetic fixtures.

The browser smoke test checks that a populated database without the legacy purge marker retains garments, a saved look, and a planner slot. It also checks the Style Lab anchor and partial outfit display. Screenshots of four routes per viewport are in the ignored `test-results` directory. The mobile Style Lab screenshot was inspected.

## Release verification still open

Expand browser coverage beyond the completed intake, Planner, and backup scenarios, measure performance in the production build, inspect all responsive states, and qualify the remaining optional provider routes. No real wardrobe, live Gemini, or live try-on verification was performed.

## Garment intake and Planner evidence

- Intake covered mock success, invalid model output, HTTP failures, manual corrections, aborted single requests, modal-close cancellation, distinct bulk payloads, retry, removal, and persisted records.
- Planner covered seven distinct looks from eight compatible combinations, single-day replacement, locked assignments, repeat reporting with one eligible look, and manual editing during Rest Day across reloads.
- Intake and Rest Day screenshots from both builds were inspected. Playback artifacts are ignored by Git under `test-results` as `intake.png` and `planner-rest.png`.
- Weather was mocked. Planner still uses one current observation when generating the week. No real wardrobe data or provider calls were used.

- Backup browser verification confirmed JSON download, dismissal preserving edits, and explicit acceptance restoring the original record. Preview screenshots are named `backup-preview.png`.
