// ABOUTME: Tests for the API-driven adapters (Workday, Greenhouse) with fetch stubbed at the network boundary.
// ABOUTME: Covers location filtering, "N Locations" aggregator handling, and salary parsing on untruncated text.

import { test, expect, describe, afterEach } from "bun:test";
import { scrape as greenhouseScrape } from "../src/platforms/greenhouse.js";
import { scrape as workdayScrape } from "../src/platforms/workday.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function jsonResponse(payload) {
  return { ok: true, status: 200, statusText: "OK", json: async () => payload };
}

function errorResponse(status) {
  return { ok: false, status, statusText: "Server Error", json: async () => ({}) };
}

const config = { timeout: 5000 };

// Filler long enough that anything appended after it sits past the 10,000-char description cap.
const FILLER = "word ".repeat(2500);

describe("greenhouse adapter", () => {
  const portal = { name: "TestCo", platform: "greenhouse", url: "https://boards-api.greenhouse.io/v1/boards/testco/jobs" };

  test("parses salary from full text even when it sits past the description cap, and filters locations", async () => {
    const payload = {
      jobs: [
        {
          title: "Staff Engineer",
          absolute_url: "https://example/gh/1",
          location: { name: "Seattle, WA" },
          content: `&lt;p&gt;${FILLER}The base salary range for this role is $120,000 - $150,000 per year.&lt;/p&gt;`,
        },
        {
          title: "Remote Multi-State",
          absolute_url: "https://example/gh/2",
          location: { name: "Remote - California; Remote - Washington" },
          content: "&lt;p&gt;Work from anywhere in listed states.&lt;/p&gt;",
        },
        {
          title: "DC Role",
          absolute_url: "https://example/gh/3",
          location: { name: "Washington, DC" },
          content: "&lt;p&gt;Not a WA job.&lt;/p&gt;",
        },
        {
          title: "Illinois Remote",
          absolute_url: "https://example/gh/4",
          location: { name: "Remote - Illinois" },
          content: "&lt;p&gt;Not a WA job either.&lt;/p&gt;",
        },
      ],
    };
    globalThis.fetch = async () => jsonResponse(payload);

    const { jobs, errors } = await greenhouseScrape(null, portal, config);
    expect(errors).toEqual([]);
    expect(jobs.map(j => j.title)).toEqual(["Staff Engineer", "Remote Multi-State"]);

    const staff = jobs[0];
    expect(staff.description.length).toBeLessThanOrEqual(10000);
    expect(staff.salary.min).toBe(120000);
    expect(staff.salary.annualized).toBe(120000);
  });
});

describe("workday adapter", () => {
  const portal = { name: "TestWd", platform: "workday", url: "https://testwd.wd1.myworkdayjobs.com/careers" };
  const apiBase = "https://testwd.wd1.myworkdayjobs.com/wday/cxs/testwd/careers";

  function mockWorkday({ postings, details }) {
    globalThis.fetch = async (url, opts) => {
      if (url === `${apiBase}/jobs` && opts?.method === "POST") {
        return jsonResponse({ jobPostings: postings });
      }
      if (url in details) {
        const d = details[url];
        return d === "fail" ? errorResponse(500) : jsonResponse(d);
      }
      throw new Error(`unexpected fetch: ${url}`);
    };
  }

  test("accepts full-state-name listings and parses salary from untruncated text", async () => {
    mockWorkday({
      postings: [
        { title: "Field Tech", locationsText: "Port Angeles, Washington", externalPath: "/job/Port-Angeles/REQ1" },
        { title: "DC Role", locationsText: "Washington, DC", externalPath: "/job/DC/REQ2" },
      ],
      details: {
        [`${apiBase}/job/Port-Angeles/REQ1`]: {
          jobPostingInfo: {
            jobDescription: `<p>${FILLER}Base pay range: $110,000 - $130,000 per year.</p>`,
            location: "Port Angeles, Washington",
          },
        },
      },
    });

    const { jobs, errors } = await workdayScrape(null, portal, config);
    expect(errors).toEqual([]);
    expect(jobs.map(j => j.title)).toEqual(["Field Tech"]);
    expect(jobs[0].description.length).toBeLessThanOrEqual(10000);
    expect(jobs[0].salary.min).toBe(110000);
    expect(jobs[0].salary.annualized).toBe(110000);
  });

  test("resolves 'N Locations' aggregator postings via detail locations", async () => {
    mockWorkday({
      postings: [
        { title: "FL Account Exec", locationsText: "3 Locations", externalPath: "/job/Remote-Florida/REQ3" },
        { title: "Solutions Eng", locationsText: "2 Locations", externalPath: "/job/Multi/REQ4" },
      ],
      details: {
        [`${apiBase}/job/Remote-Florida/REQ3`]: {
          jobPostingInfo: {
            jobDescription: "<p>Florida only.</p>",
            location: "Remote, Florida",
            additionalLocations: ["Naples, Florida", "Sarasota, Florida"],
          },
        },
        [`${apiBase}/job/Multi/REQ4`]: {
          jobPostingInfo: {
            jobDescription: "<p>Multi-site role.</p>",
            location: "Austin, Texas",
            additionalLocations: ["Seattle, WA"],
          },
        },
      },
    });

    const { jobs, errors } = await workdayScrape(null, portal, config);
    expect(errors).toEqual([]);
    expect(jobs.map(j => j.title)).toEqual(["Solutions Eng"]);
  });

  test("skips aggregator postings whose detail fetch fails, keeps partial for confirmed-WA failures", async () => {
    mockWorkday({
      postings: [
        { title: "Unknown Sites", locationsText: "4 Locations", externalPath: "/job/Unknown/REQ5" },
        { title: "Kent Role", locationsText: "Kent, WA", externalPath: "/job/Kent/REQ6" },
      ],
      details: {
        [`${apiBase}/job/Unknown/REQ5`]: "fail",
        [`${apiBase}/job/Kent/REQ6`]: "fail",
      },
    });

    const { jobs } = await workdayScrape(null, portal, config);
    expect(jobs.map(j => j.title)).toEqual(["Kent Role"]);
    expect(jobs[0].partial).toBe(true);
  });
});
