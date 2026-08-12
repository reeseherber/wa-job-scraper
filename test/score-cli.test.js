// ABOUTME: Subprocess tests for the score.js aggregate CLI: manifest cross-checks and invalid-score reporting.
// ABOUTME: Uses real files in an OS temp dir and real CLI invocations; no mocks.

import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "fs";
import os from "os";
import path from "path";

const REPO = path.resolve(import.meta.dir, "..");

const JOBS = [
  { title: "Job A", employer: "X", location: "Seattle, WA", url: "https://e/a", description: "d",
    salary: { min: 120000, max: 120000, period: "year", annualized: 120000, raw: "$120k" } },
  { title: "Job B", employer: "X", location: "Tacoma, WA", url: "https://e/b", description: "d",
    salary: { min: 110000, max: 110000, period: "year", annualized: 110000, raw: "$110k" } },
  { title: "Job C", employer: "X", location: "Remote", url: "https://e/c", description: "d",
    salary: { min: 100000, max: 100000, period: "year", annualized: 100000, raw: "$100k" } },
];

function resp(id, score) {
  return { id, score, matching_strengths: [], gaps: [], reasoning: "r" };
}

let dir;
let jobsPath;

function writeManifest(overrides = {}) {
  const manifest = {
    createdAt: "2026-08-12T00:00:00.000Z",
    jobsPath,
    profileDir: path.join(dir, "profile"),
    filters: { minSalary: 0, include: null, exclude: null },
    salaryFloor: null,
    totalJobs: 3,
    filteredJobs: 3,
    batches: [
      { id: "batch-001", jobIds: ["0", "1"], promptFile: "batch-001.md" },
      { id: "batch-002", jobIds: ["2"], promptFile: "batch-002.md" },
    ],
    ...overrides,
  };
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}

function runAggregate() {
  const proc = Bun.spawnSync(["bun", "src/score.js", "aggregate", "--jobs", jobsPath, "--batches", dir], {
    cwd: REPO,
  });
  return {
    code: proc.exitCode,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "score-cli-"));
  jobsPath = path.join(dir, "jobs.json");
  writeFileSync(jobsPath, JSON.stringify(JOBS, null, 2));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("aggregate manifest cross-checks", () => {
  test("happy path: all batches answered, no warnings", () => {
    writeManifest();
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80), resp("1", 70)]));
    writeFileSync(path.join(dir, "response-002.json"), JSON.stringify([resp("2", 60)]));
    const r = runAggregate();
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("3 merged");
    expect(r.stderr).not.toMatch(/missing/i);
  });

  test("aborts when jobs.json job count does not match the manifest", () => {
    writeManifest({ totalJobs: 5 });
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80)]));
    const r = runAggregate();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toMatch(/job count mismatch/i);
  });

  test("warns when --jobs path differs from the manifest jobsPath", () => {
    writeManifest({ jobsPath: "/somewhere/else/jobs.json" });
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80), resp("1", 70)]));
    writeFileSync(path.join(dir, "response-002.json"), JSON.stringify([resp("2", 60)]));
    const r = runAggregate();
    expect(r.code).toBe(0);
    expect(r.stderr).toMatch(/jobsPath/);
  });

  test("reports batches whose jobs got no response", () => {
    writeManifest();
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80), resp("1", 70)]));
    const r = runAggregate();
    expect(r.code).toBe(0);
    expect(r.stderr).toMatch(/missing/i);
    expect(r.stderr).toContain("batch-002");
  });

  test("reports partially answered batches, listing only the unanswered job ids", () => {
    writeManifest();
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80)]));
    writeFileSync(path.join(dir, "response-002.json"), JSON.stringify([resp("2", 60)]));
    const r = runAggregate();
    expect(r.code).toBe(0);
    expect(r.stderr).toMatch(/missing/i);
    expect(r.stderr).toMatch(/batch-001[^\n]*\b1\b/);
    expect(r.stderr).not.toMatch(/batch-001[^\n]*\b0\b/);
    expect(r.stderr).not.toContain("batch-002");
  });
});

describe("aggregate invalid-score handling", () => {
  test("non-numeric score is reported and the job gets no fit", () => {
    writeManifest();
    writeFileSync(path.join(dir, "response-001.json"), JSON.stringify([resp("0", 80), resp("1", 70)]));
    writeFileSync(path.join(dir, "response-002.json"), JSON.stringify([resp("2", "high")]));
    const r = runAggregate();
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("2 merged");
    expect(r.stderr).toMatch(/invalid score/i);
    expect(r.stderr).toContain("2");

    const scored = JSON.parse(readFileSync(path.join(dir, "scored.json"), "utf8"));
    expect(scored[2].fit).toBeUndefined();
    expect(existsSync(path.join(dir, "scored.md"))).toBe(true);
    const md = readFileSync(path.join(dir, "scored.md"), "utf8");
    expect(md).not.toContain("## null");
  });
});
