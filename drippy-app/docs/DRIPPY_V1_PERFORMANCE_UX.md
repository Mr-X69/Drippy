# Drippy V1 performance and visual review

Starting point was development commit 28da344. Work stayed on feat/drippy-v1-performance-ux.

## Production benchmark

Local Next production builds, isolated Playwright Chromium, localhost requests only. Each viewport used 300 synthetic IndexedDB garments with generated 360 × 480 JPEG data URLs, evenly split across tops, bottoms and shoes. Each cell shows the median of three reloads before and after, in milliseconds.

| Viewport | First card | Filter to Tops | Open Add |
| --- | ---: | ---: | ---: |
| 360 × 800 | 529 → 159 | 286 → 91 | 123 → 112 |
| 390 × 844 | 490 → 157 | 310 → 88 | 150 → 100 |
| 1440 × 900 | 504 → 161 | 301 → 80 | 146 → 115 |

First card uses navigation-relative performance.now after the first article becomes visible to Playwright. The element can be below the fold. This measures grid readiness, not LCP or completed photo decoding. Timed interactions include Playwright actionability checks through the 100-piece result count and visible single-garment form respectively.

Home previously mounted all 300 cards on load and reconciled the full grid during interactions. The first render now mounts 24. Total image elements fell from 303 to 27 and total DOM elements from roughly 11,272 to 1,056. Resource Timing decoded script bytes at first card ranged from 728,741–779,561 before and 671,058–730,180 after. Prefetch timing varies, so this does not establish a fixed bundle reduction.

## Changes by file

- src/app/page.tsx loads Add and Edit on demand, renders 24 more items per request, and keeps search and filtering over the entire wardrobe. Grid images use lazy loading and async decoding. Card actions wrap on small screens. The sticky Add action replaces a duplicate floating control that covered Random Match. Failed updates have text feedback.
- src/components/HomeOutfits.tsx skips unrelated parent renders and differentiates refresh and match actions. src/components/LookDetails.tsx improves shared controls and removes repeated partial-outfit text from display without editing stored explanations.
- src/components/ModalSheet.tsx uses native modal focus management and cancellation. src/components/AddGarmentModal.tsx, src/components/EditGarmentModal.tsx and src/app/planner/page.tsx use it. Planner exposes the selected day.
- src/app/globals.css improves focus visibility, sheet layout, secondary text contrast, shortcut links, reduced motion and Saved Looks expansion cues. src/components/BottomNav.tsx identifies the current page.
- src/app/settings/page.tsx labels city entry and explains local storage and AI photo use. Removed unsupported sync, encryption and model badges. src/components/BackupControls.tsx distinguishes download, preview and replacement.
- playwright.config.ts covers three sizes. e2e/wardrobe-grid.pw.ts checks incremental rendering, searching beyond the mounted cards, keyboard opening, focus return and overflow. e2e/planner.pw.ts checks Escape and reopening before manual selection.

## Verification

- npm test passed 135 tests in 14 files. npm run lint, npx tsc --noEmit --incremental false, npm run build and git diff --check passed.
- Production Playwright with three workers passed 39 tests in 35.3 seconds, 13 per viewport. Coverage includes startup preservation, intake and editing, deletion, recommendations, locks, saved looks, planner and Rest Day, weather gaps and retry, backup confirmation and restore. Synthetic data only.
- Reviewed screenshot contact sheets at all three sizes across Home, grid, Add, Edit, Style Lab, outfit details, Saved Looks, Planner, Settings and backup preview. The desktop retains the centered mobile-first layout.

## Limits and next steps

The sample is small and the generated images compress easily. No physical device, assistive technology or slow-network certification. Opening deferred forms on a cold network may cost a round trip. Home still reads the full wardrobe including image strings, and repeated Show more actions can mount all cards. The displayed result count includes all matches. No schema, stored images, transaction logic, recommendation ranking or forecast caching changed. Navigation, Planner and weather were exercised functionally, without separate latency claims. Next, profile IndexedDB transfer, memory and image decode on a low-end device using larger synthetic photos before deciding whether thumbnails or separate image storage justify their migration cost.
