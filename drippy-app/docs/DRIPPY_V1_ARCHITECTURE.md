# Drippy V1 architecture

- Next.js App Router serves Wardrobe, Style Lab, Planner, and Settings. The pages read wardrobe records in the browser through Dexie.
- IndexedDB stores garments and images, saved looks, and weekday slots. Startup performs no destructive cleanup. Reference writes and cascade deletion share the wardrobe transaction scope.
- The recommendation engine evaluates real wardrobe items locally. The shared palette and garment role classifier feed outfit generation and planner role validation.
- Gemini autotagging proposes editable metadata from garment photos. The application keeps provider settings on the server. Automated tests use synthetic images and mocked responses.
- Open-Meteo supplies weather from the selected manual city or browser location. Planner currently uses current conditions for its week. Weekly curation reads inventory and existing slots in one write transaction, reserves manual and locked looks, ranks candidate outfits against previous days, and leaves Rest Days available for manual edits. Lock metadata is optional and requires no schema migration.
- Version 1 JSON exports include images and all three stores. Restore validates the records and replaces the database in one transaction after confirmation. Location preferences live in localStorage and are applied separately.
- Style Lab currently omits the optional try-on interface. The existing VTON and alternate curation API routes still need release review.
