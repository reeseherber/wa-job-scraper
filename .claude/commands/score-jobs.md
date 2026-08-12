---
description: Score scraped jobs against the candidate profile using haiku subagents
argument-hint: [path-to-jobs.json] [flags]
---

# /score-jobs

Score scraped jobs against `profile/` using haiku subagents (rides Claude subscription, no API billing).

**Arguments:** `$ARGUMENTS` — expected format: `<path-to-jobs.json> [--min-score-salary N] [--include REGEX] [--exclude REGEX] [--out path] [--batch-size N] [--salary-floor N]`

## Steps

### 1. Parse arguments and validate

Parse `$ARGUMENTS`. Required: the jobs.json path. Optional flags pass through to prep.

**Before proceeding:** verify `profile/` has at least one `.md` or `.txt` file (not just the README). If it's empty, stop and tell the user to drop files there first (see `profile/README.md`).

### 2. Prep batches

Pick an output dir alongside the jobs file (e.g., if jobs is at `research/2026-XX-XX-scrape/private/jobs.json`, use `research/2026-XX-XX-scrape/private/.scoring/`).

Run:

```bash
bun src/score.js prep --jobs <jobs.json> --profile profile --out <out-dir> [pass-through flags]
```

Read the manifest to get the batch list.

### 3. Dispatch haiku subagents — one per batch

For every `batch-NNN.md` in the out-dir, dispatch a subagent with:

- `subagent_type: "general-purpose"`
- `model: "haiku"`
- `description: "Score jobs batch NNN"`
- `prompt`: the contents of `batch-NNN.md` plus one instruction line prepended: `"Read this prompt and return ONLY the JSON array as specified. Write the output to <out-dir>/response-NNN.json using the Write tool."`

Dispatch in **parallel batches of 8** — send 8 Agent calls in a single message, wait for all to complete, then send the next 8. This keeps the session responsive and caps concurrency.

If any subagent returns unparseable JSON, re-dispatch that single batch once with stricter instructions. If it fails twice, leave its response file missing — aggregate will skip those jobs.

### 4. Aggregate

Once all response files are written:

```bash
bun src/score.js aggregate --jobs <jobs.json> --batches <out-dir>
```

This writes `<out-dir>/scored.json` and `<out-dir>/scored.md`.

### 5. Report

Tell the user:
- Total jobs scored
- Score distribution (how many at 85+, 70-84, 55-69, <55)
- Top 10 by score, one-line each: `<score> — <title> — <employer> — <salary>`
- Path to `scored.md` for full details

**Keep the report under 300 words.** The markdown file has the details.

## Notes

- Keep `profile/` in `.gitignore` — contents are personal.
- Re-run with different jobs files or different profile content; results overwrite the out-dir.
- If a haiku subagent seems to be hallucinating scores (all 75s, for example), note it and dispatch a sonnet subagent on a sample to verify. Don't auto-rescore — just flag for the user.
