# Drippy independent wardrobe study

**Human validation is pending.** These are synthetic metadata comparisons. No reviewer has rated the study yet. Use the individual HTML files offline. Nothing is posted to a server.

## Coordinator

From `E:\Drippy\drippy-app` with Node 24 and the existing dependencies, run

```powershell
node scripts/fashion-evaluation/cli.mjs build study02
```

Keep study01 and its original keys intact. It used the earlier engine at fc149d8. The updated study02 evaluates the same 84 briefs. There are 83 reviewable pairs. The gym brief with only bath slippers cannot supply a training look, so it remains in private/unpaired.json. For a fresh batch choose an unused name, for example

```powershell
node scripts/fashion-evaluation/cli.mjs build study03 R01 R02 R03
```

Node may warn about detecting TypeScript modules in this Next.js package. The CLI uses a process-local resolver for the engine's relative imports. No package settings or application server are required.

- Under `evaluation-local/<batch>/review`, give **one different HTML file per independent person** to at least three people. Use anonymous codes only. No distribution happens automatically. Do not share the private directory, report, fixture source, batch seed or another person's answers with reviewers.
- Under `private`, cases.json contains paired synthetic inventories, facts, recommendations and comparison sources. keys.json contains each code's order and A/B mapping. baseline.json records diagnostics and a pending human summary. sparse-probes.json reruns the two previously refused inventories. All outputs under evaluation-local are Git-ignored. Store returned files there too. Keep smoke-test files in test-results only.
- Keep the batch intact. The fingerprint binds the cases, seed and images. The same inputs and codes reproduce the order. Use the original keys for returned responses. A changed engine, dataset or image set needs a new batch and separate analysis.

## Reviewer instructions

Send [the short instructions](REVIEWER_INSTRUCTIONS.md) with each assigned file.

## Analysis

Put the returned files under evaluation-local, then pass all final exports in one command. Substitute the actual filenames.

```powershell
node scripts/fashion-evaluation/cli.mjs analyse study02 evaluation-local/R01.json evaluation-local/R02.csv evaluation-local/R03.json
```

Read `private/results-<timestamp>.json`. The summary includes review coverage, normalised per-case votes, grouped ratings, agreement and concerns. The raw responses in that file are private. Reanalyse with the full updated set if a reviewer revises their answers. Duplicate reviewer/case pairs, mismatched batches and malformed files fail validation. Use unedited exports. CSV comments are JSON-encoded inside a quoted cell for spreadsheet safety.

## Later image-assisted study

1. Open `evaluation-local/study02/private/attachments.csv`. Match the garment name and colour to a purpose-created or explicitly approved evaluation image. Check the full record in cases.json if unsure. Never use personal photos, backups or the browser wardrobe.
2. Copy the image into `evaluation-local/approved-images/`. Use the exact listed stem (scenario ID, hyphen, numeric garment ID) with one lowercase extension, e.g. `F001-1.png`, `F001-1.jpg`, `F001-1.jpeg` or `F001-1.webp`. IDs repeat across briefs. Omit uncertain matches.
3. Build a new batch such as study03. The existing Sharp installation checks format and decoding, rejects duplicate formats, animation, oversized inputs (8 MiB or 24 megapixels maximum), and embeds rotated, metadata-stripped WebP copies up to 640 pixels and 400,000 bytes each. Source files remain untouched.
4. Check the illustrated pair count, new checklist and rendered cards. A missing image on either side makes both looks metadata-only. Every embedded image travels with the HTML. Verify rights and file size before distribution. Use a fully illustrated batch for image-only conclusions. Mixed-batch summaries pool evidence types.

## Verification

```powershell
npx vitest run tests/fashion-evaluation.test.ts
npx playwright test fashion-evaluation
```

See [methodology](EVALUATION_METHODOLOGY.md) and [calibration findings](CALIBRATION_FINDINGS.md).
