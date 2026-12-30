# Drippy

Drippy recommends outfits from the clothes saved in your browser. Home manages your wardrobe and daily look. Style Lab includes Saved Looks. Planner schedules outfits, and Settings manages backups and location.

## Run locally

Use Node.js 24 and npm, the versions used for local verification. From the repository root run

```sh
cd drippy-app
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). For a production build, stop the development server and run `npm run build` followed by `npm start`. Keep the same browser profile, protocol, hostname and port to see the same local wardrobe.

Use a modern browser with IndexedDB, localStorage, native dialogs and image decoding enabled. Automated checks run in Chromium at desktop and mobile viewport sizes. Physical Android, iOS and other browser engines need separate verification. Geolocation requires browser permission and a secure context such as HTTPS or localhost.

## Optional services and privacy

Core manual entry, local outfit scoring and scheduling do not need API keys. Create an untracked `drippy-app/.env.local` only for integrations you use. Restart the server after changes. Keep credentials server-side and never use a public environment variable for a secret.

- **Gemini** supports garment photo suggestions. Set `GEMINI_API_KEY`. The server also accepts `GOOGLE_API_KEY` or `GOOGLE_GENAI_API_KEY`. Optionally select a compatible model with `GEMINI_MODEL`. Provider quotas and charges may apply.
- **Open-Meteo** provides city search and weather without an API key. A configured manual city takes precedence over browser geolocation. Search and forecast requests share the city query or coordinates with the provider. Planning works without a forecast.
- **FLUX VTO v2** powers optional local [Virtual try-on](docs/AI_INTAKE_AND_TRY_ON.md). It needs a server-side BFL key, paid Gemini framing checks, and explicit consent per generation. Run only on loopback.

Selecting or dropping a photo in Add Garment automatically requests AI analysis, including for bulk imports. The browser sends the processed image to the app server, which forwards it to Gemini when configured. Review suggestions before saving. For local-only entry, enter details manually without a photo in Add. Edit can attach a local photo without AI analysis. Remote image URLs depend on the external host.

Local file uploads in Add and Edit must be decodable images of at most 20 MiB each. The browser prepares a JPEG up to 1200 pixels on the long edge. Where the background can be separated, you can save a transparent cutout with its prepared original. Keep originals separately if you need full resolution.

## Storage and recovery

Garments, looks and Planner slots live in IndexedDB. Location and preferences use browser storage. There is no account sync. Clearing site data, deleting a browser profile, storage eviction or ending private browsing can remove local records. Already loaded screens can perform local operations without connectivity. Loading or reloading the app requires access to the server. AI and weather require a network connection.

1. In Settings, download a backup before clearing storage, changing devices or replacing a wardrobe. Protect the JSON file as private data. It can contain photos and location information.
2. Preview the file in Settings and check the counts. The version 1 format includes garments, saved looks, Planner slots and location. It does not include every display preference or embed remote photos referenced by URL.
3. Download the current wardrobe first. Confirm replacement only when ready. Restore replaces garments, sources, looks and plans in one transaction and applies location separately. Private previews are excluded by default. Including them adds an unencrypted photo archive and replaces local history upon confirmed restore. Verify the location after reload.
4. A rejected preview leaves the current data unchanged. Keep the original file. If an older export reports a Planner role mismatch and you still have the original wardrobe, correct the affected assignment there and export again. If storage is full, free unrelated space and retry without clearing Drippy data.

Changing a garment category may invalidate a scheduled role. Drippy lists affected assignments before saving. Cancel to keep everything unchanged. Confirm to remove just the incompatible references. Remaining locked pieces stay locked. An empty slot can be curated again unless it is a Rest Day.

## Verification

Run from `drippy-app`. Install Chromium for Playwright once with `npx playwright install chromium`.

```sh
npm test
npm run lint
npx tsc --noEmit --incremental false
npm run build
npx playwright test
```

Playwright starts a separate local production server on port 3117 by default. Set `DRIPPY_TEST_PORT` to use another free port. Tests use isolated browser contexts and synthetic data. Never use personal backups as fixtures.
