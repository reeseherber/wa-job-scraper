// ABOUTME: Tests for the shared WA/remote location matcher used by API-driven adapters.
// ABOUTME: Covers full-state-name "Washington" vs "Washington, DC" and Workday "N Locations" aggregator detection.

import { test, expect, describe } from "bun:test";
import { matchesWaOrRemote, isLocationAggregator } from "../src/lib/location.js";

describe("matchesWaOrRemote", () => {
  test("rejects empty/null", () => {
    expect(matchesWaOrRemote("")).toBe(false);
    expect(matchesWaOrRemote(null)).toBe(false);
    expect(matchesWaOrRemote(undefined)).toBe(false);
  });

  test("accepts WA cities and the WA abbreviation", () => {
    expect(matchesWaOrRemote("Seattle, WA")).toBe(true);
    expect(matchesWaOrRemote("Tukwila, WA")).toBe(true);
    expect(matchesWaOrRemote("Bellevue")).toBe(true);
  });

  test("accepts full state name for cities off the allowlist", () => {
    expect(matchesWaOrRemote("Port Angeles, Washington")).toBe(true);
    expect(matchesWaOrRemote("Burien, Washington")).toBe(true);
    expect(matchesWaOrRemote("Covington, Washington")).toBe(true);
  });

  test("accepts bare full state name", () => {
    expect(matchesWaOrRemote("Washington, United States")).toBe(true);
    expect(matchesWaOrRemote("Washington, USA, Remote")).toBe(true);
  });

  test("accepts multi-state remote listings that include Washington", () => {
    expect(
      matchesWaOrRemote("Remote - California; Remote - Colorado; Remote - Oregon; Remote - Washington"),
    ).toBe(true);
    expect(
      matchesWaOrRemote("California, USA, Remote; Colorado, USA, Remote; Washington, USA, Remote"),
    ).toBe(true);
  });

  test("rejects Washington, DC in all spellings", () => {
    expect(matchesWaOrRemote("Washington, DC")).toBe(false);
    expect(matchesWaOrRemote("Washington, D.C.")).toBe(false);
    expect(matchesWaOrRemote("Washington DC")).toBe(false);
    expect(matchesWaOrRemote("Remote - Washington, D.C.")).toBe(false);
    expect(matchesWaOrRemote("District of Columbia")).toBe(false);
  });

  test("rejects Washington County (Oregon)", () => {
    expect(matchesWaOrRemote("Washington County, Oregon")).toBe(false);
  });

  test("accepts plain Remote", () => {
    expect(matchesWaOrRemote("Remote")).toBe(true);
    expect(matchesWaOrRemote("Remote, United States")).toBe(true);
  });

  test("rejects Remote pinned to a non-WA state", () => {
    expect(matchesWaOrRemote("Remote - Illinois")).toBe(false);
    expect(matchesWaOrRemote("Remote - Oregon")).toBe(false);
  });

  test("rejects non-WA locations", () => {
    expect(matchesWaOrRemote("New York, NY")).toBe(false);
    expect(matchesWaOrRemote("Austin, Texas")).toBe(false);
  });
});

describe("isLocationAggregator", () => {
  test("matches Workday 'N Locations' collapsed strings", () => {
    expect(isLocationAggregator("2 Locations")).toBe(true);
    expect(isLocationAggregator("3 Locations")).toBe(true);
    expect(isLocationAggregator("26 Locations")).toBe(true);
  });

  test("does not match real locations or empty text", () => {
    expect(isLocationAggregator("Seattle, WA")).toBe(false);
    expect(isLocationAggregator("Remote")).toBe(false);
    expect(isLocationAggregator("Locations")).toBe(false);
    expect(isLocationAggregator("")).toBe(false);
  });
});
