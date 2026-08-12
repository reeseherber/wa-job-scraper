# profile/

Drop any files here describing your background, preferences, or targets. Everything in this folder except this README is gitignored.

The `/score-jobs` slash command concatenates every `.md` and `.txt` file in this folder (alphabetical) and passes it to haiku subagents to score each scraped job posting.

## Suggested files

Any subset — add what's useful, skip what isn't.

- **`resume.md`** — employment history, dates, scope, technologies, education
- **`skills.md`** — technical skills, domain knowledge, tools, languages
- **`targets.md`** — target roles, industries, salary floor, location preferences (on-site / hybrid / remote), company size preferences
- **`achievements.md`** — specific projects/outcomes/metrics you'd want a hiring manager to weigh
- **`disqualifiers.md`** — roles/industries/company types to exclude
- **`context.md`** — anything else — family constraints, commute radius, timeline urgency

## Tips

- Write in first person. Concrete specifics beat generic descriptions.
- Numbers help. "Managed $3M budget" scores better than "managed large budget."
- Mention soft skills once; don't repeat across files (token waste).
- If you have a PDF resume, copy-paste the text into `resume.md` — the scorer reads text files.

## Example skeleton

```markdown
# resume.md

## Current role: Operations Manager — Acme Logistics, 2021–present
- Run daily operations for a 40-person distribution team
- Own vendor contracts and a $1.2M annual operating budget
- Report monthly KPIs to the executive team
- ...

## Prior: ...
```
