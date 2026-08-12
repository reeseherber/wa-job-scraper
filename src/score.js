#!/usr/bin/env bun
// ABOUTME: CLI for fit-scoring scraped jobs against a candidate profile.
// ABOUTME: `prep` builds haiku prompts; `aggregate` merges subagent responses.

import { promises as fs } from 'fs';
import path from 'path';
import { buildBatches } from './score/prep.js';
import { mergeScores, formatScoredMarkdown, isValidScore } from './score/aggregate.js';

const HELP = `Usage: bun src/score.js <command> [flags]

Commands:
  prep       Split jobs into batches and write haiku scoring prompts.
  aggregate  Merge subagent JSON responses back into jobs + write outputs.

prep flags:
  --jobs <path>           path to jobs.json (required)
  --profile <dir>         profile directory (required)
  --out <dir>             output dir for batch prompts (default: .scoring)
  --batch-size <n>        jobs per batch (default: 15)
  --min-score-salary <n>  pre-filter jobs below this annualized salary (default: 0)
  --salary-floor <n>      recorded in manifest; used by aggregate for salary_aligned flag
  --include <regex>       optional title regex pre-filter
  --exclude <regex>       optional title regex pre-filter

aggregate flags:
  --jobs <path>           path to jobs.json (required)
  --batches <dir>         dir containing response-NNN.json files (default: .scoring)
  --manifest <path>       path to manifest.json (default: <batches>/manifest.json)
  --out-json <path>       output scored.json (default: <batches>/scored.json)
  --out-md <path>         output scored.md (default: <batches>/scored.md)
`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = val;
        i += 1;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

async function loadProfile(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir);
  } catch (e) {
    throw new Error(`profile dir not found: ${dir}`);
  }
  const files = entries
    .filter(f => (f.endsWith('.md') || f.endsWith('.txt')) && !f.startsWith('.') && f !== 'README.md')
    .sort();
  if (files.length === 0) {
    throw new Error(`profile dir empty (no .md/.txt files): ${dir}`);
  }
  const parts = [];
  for (const f of files) {
    const content = await fs.readFile(path.join(dir, f), 'utf8');
    parts.push(`--- ${f} ---\n${content.trim()}`);
  }
  return parts.join('\n\n');
}

function assignIds(jobs) {
  return jobs.map((j, i) => ({ ...j, id: j.id ?? String(i) }));
}

async function runPrep(args) {
  if (!args.jobs) throw new Error('--jobs required');
  if (!args.profile) throw new Error('--profile required');
  const outDir = args.out || '.scoring';
  const batchSize = Number(args['batch-size'] || 15);
  const minSalary = Number(args['min-score-salary'] || 0);
  const include = args.include ? new RegExp(args.include, 'i') : null;
  const exclude = args.exclude ? new RegExp(args.exclude, 'i') : null;

  const raw = await fs.readFile(args.jobs, 'utf8');
  const allJobs = assignIds(JSON.parse(raw));
  const filtered = allJobs.filter(j => {
    if (minSalary > 0) {
      if (j.salary?.annualized == null) return false;
      if (j.salary.annualized < minSalary) return false;
    }
    if (include && !include.test(j.title)) return false;
    if (exclude && exclude.test(j.title)) return false;
    return true;
  });

  const profileText = await loadProfile(args.profile);
  const batches = buildBatches(filtered, profileText, { batchSize });

  await fs.mkdir(outDir, { recursive: true });
  for (const b of batches) {
    await fs.writeFile(path.join(outDir, `${b.id}.md`), b.prompt);
  }
  const manifest = {
    createdAt: new Date().toISOString(),
    jobsPath: path.resolve(args.jobs),
    profileDir: path.resolve(args.profile),
    filters: { minSalary, include: args.include || null, exclude: args.exclude || null },
    salaryFloor: args['salary-floor'] ? Number(args['salary-floor']) : null,
    totalJobs: allJobs.length,
    filteredJobs: filtered.length,
    batches: batches.map(b => ({ id: b.id, jobIds: b.jobIds, promptFile: `${b.id}.md` })),
  };
  await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  process.stdout.write(
    `Prep complete.\n` +
    `  ${allJobs.length} total jobs → ${filtered.length} after filters → ${batches.length} batches of up to ${batchSize}.\n` +
    `  Prompts: ${outDir}/batch-NNN.md\n` +
    `  Manifest: ${outDir}/manifest.json\n\n` +
    `Next: dispatch a haiku subagent per batch file, write each response to ${outDir}/response-NNN.json.\n` +
    `Then run: bun src/score.js aggregate --jobs ${args.jobs} --batches ${outDir}\n`
  );
}

function stripJsonFence(text) {
  const m = text.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  return m ? m[1] : text;
}

async function runAggregate(args) {
  if (!args.jobs) throw new Error('--jobs required');
  const batchesDir = args.batches || '.scoring';
  const manifestPath = args.manifest || path.join(batchesDir, 'manifest.json');
  const outJson = args['out-json'] || path.join(batchesDir, 'scored.json');
  const outMd = args['out-md'] || path.join(batchesDir, 'scored.md');

  const raw = await fs.readFile(args.jobs, 'utf8');
  const jobs = assignIds(JSON.parse(raw));

  let manifest;
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  } catch (e) {
    manifest = { salaryFloor: null, batches: [] };
  }

  if (manifest.totalJobs != null && jobs.length !== manifest.totalJobs) {
    throw new Error(`job count mismatch: jobs.json has ${jobs.length} jobs but manifest expects ${manifest.totalJobs}`);
  }

  const warnings = [];
  const resolvedJobsPath = path.resolve(args.jobs);
  if (manifest.jobsPath && manifest.jobsPath !== resolvedJobsPath) {
    warnings.push(`--jobs path (${resolvedJobsPath}) does not match manifest jobsPath (${manifest.jobsPath})`);
  }

  const responses = [];
  const unparseable = [];
  const files = await fs.readdir(batchesDir);
  const responseFiles = files.filter(f => /^response-\d+\.json$/.test(f) || /^batch-\d+\.response\.json$/.test(f)).sort();
  for (const f of responseFiles) {
    const text = await fs.readFile(path.join(batchesDir, f), 'utf8');
    try {
      const parsed = JSON.parse(stripJsonFence(text));
      if (Array.isArray(parsed)) responses.push(...parsed);
      else responses.push(parsed);
    } catch (e) {
      unparseable.push(`${f}: ${e.message}`);
    }
  }

  const respondedIds = new Set(responses.filter(r => r && r.id != null).map(r => String(r.id)));
  for (const batch of manifest.batches || []) {
    const jobIds = batch.jobIds || [];
    const unanswered = jobIds.filter(id => !respondedIds.has(String(id)));
    if (unanswered.length > 0) {
      warnings.push(`batch ${batch.id} is missing responses for job id(s): ${unanswered.join(', ')}`);
    }
  }

  const invalidIds = responses
    .filter(r => r && r.id != null && !isValidScore(r.score))
    .map(r => String(r.id));
  if (invalidIds.length) {
    warnings.push(`invalid score for job id(s): ${invalidIds.join(', ')}`);
  }

  const thresholds = {
    salaryFloor: manifest.salaryFloor || null,
  };
  const merged = mergeScores(jobs, responses, thresholds);
  const scoredCount = merged.filter(j => j.fit).length;

  await fs.writeFile(outJson, JSON.stringify(merged, null, 2));
  await fs.writeFile(outMd, formatScoredMarkdown(merged));

  process.stdout.write(
    `Aggregate complete.\n` +
    `  ${jobs.length} jobs, ${responses.length} score entries, ${scoredCount} merged.\n` +
    `  ${outJson}\n  ${outMd}\n`
  );
  if (warnings.length) {
    process.stderr.write(`\nWarnings:\n${warnings.map(w => `  - ${w}`).join('\n')}\n`);
  }
  if (unparseable.length) {
    process.stderr.write(`\nUnparseable response files:\n${unparseable.map(m => `  - ${m}`).join('\n')}\n`);
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const cmd = args._[0];
  try {
    if (cmd === 'prep') await runPrep(args);
    else if (cmd === 'aggregate') await runAggregate(args);
    else {
      process.stdout.write(HELP);
      process.exit(cmd ? 2 : 0);
    }
  } catch (e) {
    process.stderr.write(`Error: ${e.message}\n`);
    process.exit(1);
  }
}

await main();
