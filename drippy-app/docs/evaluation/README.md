# Drippy independent wardrobe study

**Human validation is pending.** These are synthetic metadata comparisons. No reviewer has rated the study yet. Use the individual HTML files offline. Nothing is posted to a server.

## Coordinator

From `E:\Drippy\drippy-app` with Node 24 and the existing dependencies, run

```powershell
node scripts/fashion-evaluation/cli.mjs build study01
```

The local study01 batch was prepared during development. On another checkout this command recreates it. For a fresh batch choose an unused name, for example

```powershell
node scripts/fashion-evaluation/cli.mjs build study02 R04 R05 R06 R07
```

Node may warn about detecting TypeScript modules in this Next.js package. The CLI uses a process-local resolver for the engine's relative imports. No package settings or application server are required.

- Under `evaluation-local/<batch>/review`, give **one different HTML file per independent person** to at least three people. Use anonymous codes only. No distribution happens automatically. Do not share the private directory, report, fixture source, batch seed or another person's answers with reviewers.
- Under `private`, cases.json contains synthetic inventories, metadata coverage, facts, both primary recommendations, the actual compared candidates and their source. keys.json contains each code's order and A/B mapping. baseline.json records diagnostics and a pending human summary. sparse-probes.json includes the two unpaired failures. This directory and all outputs under evaluation-local are Git-ignored. Store returned files there too.
- Keep the batch intact. The fingerprint binds the cases, seed and images. The same inputs and codes reproduce the order. Use the original keys for returned responses. A changed engine, dataset or image set needs a new batch and separate analysis.

## Reviewer instructions

Open the assigned HTML in a modern browser. Work independently without comparing answers. Consider the stated setting and the whole outfit. Judge each look on four 1–5 scales. Choose A, B, equally good or neither. Select a concern or leave a short explanation if helpful. Avoid names and identifying details. Record before navigating. Skip briefs you cannot judge. Return to a recorded choice to revise it.

Export JSON or CSV before closing or refreshing. Resume by opening the same HTML and importing your last file. Files contain completed cases only. The tool never saves to a personal wardrobe or sends responses. Return **one latest export** privately to the coordinator through an agreed channel. Take breaks across the 84 cases.

## Analysis

Put the returned files under evaluation-local, then pass all final exports in one command. Substitute the actual filenames.

```powershell
node scripts/fashion-evaluation/cli.mjs analyse study01 evaluation-local/R01.json evaluation-local/R02.csv evaluation-local/R03.json
```

Read `private/results-<timestamp>.json`. The summary includes review coverage, normalised per-case votes, grouped ratings, agreement and concerns. The raw responses in that file are private. Reanalyse with the full updated set if a reviewer revises their answers. Duplicate reviewer/case pairs, mismatched batches and malformed files fail validation. Use unedited exports. CSV comments are JSON-encoded inside a quoted cell for spreadsheet safety.

## Later image-assisted study

Read private/image-manifest.json to match scenario ID, fixture ID, name and colour to a PNG filename. Put only purpose-created or explicitly consented evaluation PNGs stripped of identifying metadata (at most 500,000 bytes each) in `evaluation-local/approved-images/`. Never use the browser wardrobe, backups or personal photos. Build a **new** batch. Both candidates must have every piece attached before images appear for a pair. Check the rendered cards and rights before sharing. Keep metadata-only and visually supported judgments separate. Any images included in a packet travel with that file.

## Verification

```powershell
npx vitest run tests/fashion-evaluation.test.ts
npx playwright test fashion-evaluation
```

See [methodology](EVALUATION_METHODOLOGY.md) and [calibration findings](CALIBRATION_FINDINGS.md).
