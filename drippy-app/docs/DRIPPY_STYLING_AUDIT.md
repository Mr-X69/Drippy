# Outfit intelligence audit at 9427dd3

Run `npx vitest run tests/styling-audit.test.ts --reporter=verbose` from drippy-app. This uses synthetic objects and process-local fake IndexedDB. No Gemini calls, photographs or browser data are needed. The fixtures specify expected role-ordered IDs before generation. For example, 124 means the first, second and fourth supplied garments. Each row prints the brief, expected and selected IDs, verdict, actual pieces, production colour score and explanation. A green test means the experiment ran and its integrity checks passed. Read the misses separately.

## What the benchmark measures

Each brief asks one question about a specific choice, acceptable combination, partial outfit or refusal. The primary measure is exact agreement with the brief. There is no weighted fashion index. Cases share garments and some deliberately isolate a single possible combination. Acceptance alone is weaker evidence than winning against alternatives. These are editorial expectations for a conventional dress code and balanced everyday or experimental styling. They are neither wearer ratings nor a representative sample.

| Focus | Matched | Rationale and observations |
|---|---:|---|
| Colour | 9/9 | Test tonal and adjacent hues, complementary contrast, neutral grounding, value separation and restraint with a bright second colour. Five choices had alternatives. Red and cyan with white is a bold Creative acceptance case, not proof of everyday wearability. |
| Garment | 4/4 | Prefer coherent separates and check that a relaxed top can pair with a tapered bottom. A positive fit bonus cannot assess drape, lengths or intentional oversized sets. |
| Footwear | 3/5 | Shoes must serve the activity and dress code. The same running shoes lost eligibility when only their name identified them. Unclassified pool slides filled a formal footwear gap. |
| Pattern and texture | 2/5 | Prefer a single focal print or a quieter secondary scale. Everyday chose plain bottoms with stripes. Creative chose competing checks over both plain and finer options in separate trials. A third print added no further penalty. The ribbed tee won the Creative texture comparison. |
| Occasion | 6/7 | Check work, smart casual, college, outing, formal one-piece, dinner and gym refusal. Dinner selected slides over loafers. Party is absent from the engine and Studio occasion list. Fest / Traditional maps to outing and cannot stand in for all parties. |
| Weather | 4/4 | Prefer recorded linen in heat, a winter coat in cold, protection over suede in rain and wind coverage. Only small pools here. See the larger counterexample below. |
| Whole outfit and constraints | 4/6 | Check unsuitable formal combinations, incomplete base, laundry, locks and missing shoes. Both failures combined individually neutral pieces into unsuitable formal looks. |

Across 40 briefs there were 32 matches. No fabricated IDs were observed. This benchmark does not assess how accurately the camera identifies materials, print scale or colour. The synthetic metadata is intentionally varied in completeness.

## Evidence beyond individual cases

- Both a dress shirt with suit trousers and Oxfords and a dress shirt with swim trunks and slides earned 35/35 for colour. The second passed formal validation because one tailored base piece was sufficient and the others had unknown formality. Adding the good formal core to history caused slides to displace available Oxfords.
- Reassigning the lower footwear ID to loafers instead of slides changed the dinner winner. Unknown evidence can tie a positive match because the formality average ignores unknowns.
- With eight white winter sweaters before a white linen shirt at 27–35°C, a winter sweater won. Giving linen the first ID reversed the result. The eight-candidate shortlist drops later same-colour tops before weather evaluation.
- Switching modes changed the chosen names in 4 of 23 complete-target briefs with multiple items in a role. Some alternatives are intentionally invalid, so this is a sensitivity check, not a desired change rate.
- A synthetic week with duplicate-looking garments produced seven distinct ID combinations but two visible looks by name, differing only in footwear. A second wardrobe with three distinct tops, two bottoms and two shoes produced seven different cores and five top/bottom pairs. The rainy first day used waterproof boots. The protected-day trial preserved Monday's manual assignment and Tuesday's Rest Day. Friday regeneration left the other days unchanged.

## Production path and priorities

1. AddGarmentModal and EditGarmentModal persist optional details from garment-vision. New items default to all-season. The intake vocabulary has four occasion labels. Check name-only, contradictory and unknown evidence before adding more labels. Prefer a partial formal look over known leisure footwear. Preserve ambiguous garments for flexible briefs.
2. In outfit-engine, normalizeCategoryToRole and inferFormality feed generateDeterministicOutfit. Move clearly evidenced compatibility and weather suitability into bounded candidate selection. Keep hard availability and user locks. Measure shortlist recall against small exhaustive reference wardrobes before changing limits.
3. scorePalette uses OKLCH from colors.ts, including distinct secondary colours. It lacks fabric-area weighting. Keep it separate from whole-look judgment. Test print count, scale and focal dominance against restrained print mixes and intentionally bold looks. Unknown scale must remain unknown.
4. weekly-planner.curatePlanner ranks sequentially using history and per-day forecasts. Prefer credible repeats over weak substitutions and distinguish visible variation from duplicate IDs. Avoid treating different cuts as identical just because colours match. Check Home, OutfitStudio and Planner separately because history and lock inputs differ.
5. daily-look restores selected IDs through generation. saved-looks rechecks availability, roles and formality before Planner assignment. Preserve saved user choices and report conflicts instead of silently restyling them. Validate future changes with blinded side-by-side judgments from people using synthetic or consented looks, including cultural dress, understated colour palettes and deliberate maximalism.
