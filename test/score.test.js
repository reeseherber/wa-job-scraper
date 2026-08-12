// ABOUTME: Tests for scoring prep (batching + prompt assembly) and aggregation.
// ABOUTME: Does not invoke any LLM; tests pure functions only.

import { test, expect, describe } from "bun:test";
import { buildBatches, truncateDescription } from "../src/score/prep.js";
import { mergeScores } from "../src/score/aggregate.js";

const sampleJobs = [
  {
    id: "a",
    title: "Senior SDE",
    employer: "Anthropic",
    location: "Seattle, WA",
    salary: { min: 300000, max: 500000, period: "year", annualized: 300000, raw: "$300k-$500k" },
    description: "Build things. Requirements: 8 years experience. Python, Rust.",
    url: "https://example/a",
  },
  {
    id: "b",
    title: "Admin Assistant",
    employer: "Acme",
    location: "Tacoma, WA",
    salary: { min: 55000, max: 70000, period: "year", annualized: 55000, raw: "$55k-$70k" },
    description: "Schedule meetings. Support executive.",
    url: "https://example/b",
  },
  {
    id: "c",
    title: "Executive Assistant",
    employer: "BigCo",
    location: "Bellevue, WA",
    salary: { min: 90000, max: 110000, period: "year", annualized: 90000, raw: "$90k" },
    description: "EA role supporting C-suite.",
    url: "https://example/c",
  },
];

describe("buildBatches", () => {
  test("splits jobs into batches of configured size", () => {
    const batches = buildBatches(sampleJobs, "my profile text", { batchSize: 2 });
    expect(batches).toHaveLength(2);
    expect(batches[0].jobIds).toEqual(["a", "b"]);
    expect(batches[1].jobIds).toEqual(["c"]);
  });

  test("each batch prompt contains profile and every job's title", () => {
    const batches = buildBatches(sampleJobs, "CANDIDATE_PROFILE_MARKER", { batchSize: 10 });
    expect(batches).toHaveLength(1);
    const p = batches[0].prompt;
    expect(p).toContain("CANDIDATE_PROFILE_MARKER");
    expect(p).toContain("Senior SDE");
    expect(p).toContain("Admin Assistant");
    expect(p).toContain("Executive Assistant");
  });

  test("prompt asks for JSON array output keyed by id", () => {
    const batches = buildBatches(sampleJobs.slice(0, 1), "profile", { batchSize: 10 });
    const p = batches[0].prompt;
    expect(p).toMatch(/JSON array/i);
    expect(p).toMatch(/\bid\b/);
    expect(p).toMatch(/\bscore\b/);
  });

  test("job descriptions wrapped in delimited blocks to block prompt injection", () => {
    const batches = buildBatches(sampleJobs.slice(0, 1), "profile", { batchSize: 10 });
    const p = batches[0].prompt;
    expect(p).toMatch(/<job_description[\s>]/);
    expect(p).toMatch(/<\/job_description>/);
  });
});

describe("truncateDescription", () => {
  test("keeps short descriptions intact", () => {
    const s = "short";
    expect(truncateDescription(s, 100)).toBe(s);
  });

  test("truncates long descriptions and appends notice", () => {
    const long = "x".repeat(20000);
    const out = truncateDescription(long, 5000);
    expect(out.length).toBeLessThan(long.length);
    expect(out).toMatch(/truncated/i);
  });
});

describe("mergeScores", () => {
  const thresholds = { salaryFloor: 100000, onsite: "WA" };

  test("adds fit object to each scored job", () => {
    const responses = [
      {
        id: "a",
        score: 72,
        matching_strengths: ["years of experience match"],
        gaps: ["Rust"],
        reasoning: "Strong on Python but gap on Rust.",
      },
    ];
    const result = mergeScores(sampleJobs.slice(0, 1), responses, thresholds);
    expect(result[0].fit).toBeDefined();
    expect(result[0].fit.score).toBe(72);
    expect(result[0].fit.matching_strengths).toEqual(["years of experience match"]);
    expect(result[0].fit.gaps).toEqual(["Rust"]);
  });

  test("computes salary_aligned from job salary vs floor", () => {
    const responses = [
      { id: "a", score: 80, matching_strengths: [], gaps: [], reasoning: "" },
      { id: "b", score: 80, matching_strengths: [], gaps: [], reasoning: "" },
    ];
    const result = mergeScores(sampleJobs.slice(0, 2), responses, thresholds);
    expect(result[0].fit.salary_aligned).toBe(true);
    expect(result[1].fit.salary_aligned).toBe(false);
  });

  test("computes location_compatible from WA location", () => {
    const responses = [
      { id: "a", score: 80, matching_strengths: [], gaps: [], reasoning: "" },
    ];
    const result = mergeScores(sampleJobs.slice(0, 1), responses, thresholds);
    expect(result[0].fit.location_compatible).toBe(true);
  });

  test("jobs without a matching response get no fit field", () => {
    const result = mergeScores(sampleJobs, [], thresholds);
    for (const j of result) expect(j.fit).toBeUndefined();
  });

  test("preserves original job fields", () => {
    const responses = [{ id: "a", score: 50, matching_strengths: [], gaps: [], reasoning: "" }];
    const result = mergeScores(sampleJobs.slice(0, 1), responses, thresholds);
    expect(result[0].title).toBe("Senior SDE");
    expect(result[0].url).toBe("https://example/a");
  });

  test("non-numeric score responses attach no fit instead of null", () => {
    const responses = [
      { id: "a", score: "high", matching_strengths: [], gaps: [], reasoning: "hallucinated" },
      { id: "b", score: 65, matching_strengths: [], gaps: [], reasoning: "" },
    ];
    const result = mergeScores(sampleJobs.slice(0, 2), responses, thresholds);
    expect(result[0].fit).toBeUndefined();
    expect(result[1].fit.score).toBe(65);
  });
});
