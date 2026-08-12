// ABOUTME: Merges haiku subagent scoring responses back into job records.
// ABOUTME: Adds rule-based salary/location/seniority checks alongside LLM score.

const WA_CITY_RE = /\b(WA|Seattle|Tacoma|Bellevue|Redmond|Kirkland|Everett|Olympia|Renton|Puyallup|Auburn|Federal Way|Kent|Tukwila|Issaquah|Bothell)\b/i;
const REMOTE_RE = /\bRemote\b/i;

function salaryAligned(job, floor) {
  if (!floor) return true;
  if (job.salary?.annualized == null) return null;
  return job.salary.annualized >= floor;
}

function locationCompatible(job) {
  const loc = job.location || '';
  return WA_CITY_RE.test(loc) || REMOTE_RE.test(loc);
}

export function isValidScore(score) {
  return typeof score === 'number' && Number.isFinite(score);
}

export function mergeScores(jobs, responses, thresholds = {}) {
  const byId = new Map();
  for (const r of responses) {
    if (r && r.id != null) byId.set(String(r.id), r);
  }
  return jobs.map(j => {
    const r = byId.get(String(j.id));
    if (!r || !isValidScore(r.score)) return j;
    const fit = {
      score: Math.max(0, Math.min(100, Math.round(r.score))),
      matching_strengths: Array.isArray(r.matching_strengths) ? r.matching_strengths : [],
      gaps: Array.isArray(r.gaps) ? r.gaps : [],
      reasoning: typeof r.reasoning === 'string' ? r.reasoning : '',
      salary_aligned: salaryAligned(j, thresholds.salaryFloor),
      location_compatible: locationCompatible(j),
    };
    return { ...j, fit };
  });
}

export function formatScoredMarkdown(jobs) {
  const scored = jobs.filter(j => j.fit);
  scored.sort((a, b) => (b.fit.score || 0) - (a.fit.score || 0));
  const lines = [
    `# Scored jobs (${scored.length})`,
    ``,
    `Sorted by fit score (highest first). Salary/location flags computed in JS.`,
    ``,
  ];
  for (const j of scored) {
    const { fit } = j;
    const salary = j.salary?.min != null
      ? `$${j.salary.min.toLocaleString()}${j.salary.max !== j.salary.min ? `-$${j.salary.max.toLocaleString()}` : ''}`
      : 'not listed';
    const flags = [
      fit.salary_aligned === false ? 'salary-low' : null,
      fit.location_compatible === false ? 'location-mismatch' : null,
    ].filter(Boolean).join(', ');
    lines.push(`## ${fit.score} — ${j.title}`);
    lines.push(`**${j.employer}** — ${j.location || 'unknown'} — ${salary}${flags ? `  *(${flags})*` : ''}`);
    lines.push(``);
    lines.push(`${fit.reasoning}`);
    lines.push(``);
    if (fit.matching_strengths.length) {
      lines.push(`**Strengths:**`);
      for (const s of fit.matching_strengths) lines.push(`- ${s}`);
      lines.push(``);
    }
    if (fit.gaps.length) {
      lines.push(`**Gaps:**`);
      for (const g of fit.gaps) lines.push(`- ${g}`);
      lines.push(``);
    }
    lines.push(`[Apply](${j.url})`);
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  }
  return lines.join('\n');
}
