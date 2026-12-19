# Assistant directory submissions (owner approved 2026-12-19)

The answers both forms ask for, ready to paste. Submitting needs the owner's own signed-in developer account, so the owner sends
them; then set the status in `DIRECTORY_LISTINGS` (`src/lib/mcp/tracking.ts`) to `submitted`.

- Claude connectors directory: https://claude.ai/directory/manage
- ChatGPT plugin directory: https://platform.openai.com/plugins (upload `docs/marketing/nextchapter-chatgpt-plugin.zip`)

## Claude: step by step

1. At https://claude.ai/directory/manage/new, "What would you like to submit?": choose **MCP connector** (not Plugin bundle).
2. Paste the fields from the tables below: name, server URL, no authentication, icon, descriptions, links, example prompts,
   reviewer notes.

## ChatGPT: step by step

1. Verify the developer identity first: platform.openai.com, Settings, Organization, verification (business: NextChapter).
2. At https://platform.openai.com/plugins, "Upload new or existing plugin": choose the verified identity, upload
   `docs/marketing/nextchapter-chatgpt-plugin.zip` (its source is `docs/marketing/chatgpt-plugin/`, checked against the
   agent-plugins.org 1.0.0 schemas).
3. MCPs, Connect: server URL https://launchyournextchapter.com/api/mcp, Authentication **None**.
4. Domain verification: copy the token OpenAI shows. It is served at https://launchyournextchapter.com/.well-known/openai-apps-challenge
   once the Vercel variable `OPENAI_APPS_CHALLENGE` holds it and production redeploys (Claude sets it).
5. Review details: the test cases are in the ZIP; the form also asks for a demo video link (a screen recording of ChatGPT
   answering one of the example prompts with the plugin).
6. Submit for review and accept the attestations. After approval, Publish.

## The server

| Field | Answer |
|---|---|
| Name | NextChapter |
| Server URL | https://launchyournextchapter.com/api/mcp |
| Transport | Streamable HTTP (JSON-RPC over POST) |
| Authentication | None. Public data only; no account needed |
| Icon | https://launchyournextchapter.com/mcp-icon.png (512 × 512 PNG) |
| Website | https://launchyournextchapter.com |
| About the server | https://launchyournextchapter.com/mcp |
| Privacy policy | https://launchyournextchapter.com/privacy-policy (section "AI assistants and our public MCP server") |
| Terms | https://launchyournextchapter.com/terms |
| Support contact | support@launchyournextchapter.com |
| Category | Career / jobs / productivity |
| Write actions | None. All seven tools are read-only (`readOnlyHint: true`) |

## Short description (one line)

Live professional job openings, a résumé score with fixes, layoff notices and unemployment benefits by state, from NextChapter's own data.

## Long description

NextChapter helps professionals find their next job. This connector gives your assistant NextChapter's own live data: current
professional openings at U.S. employers with AI exposure and the employer's recent layoff notices, a résumé score out of 100 with
the exact fix for each problem, WARN layoff notices by employer and state, unemployment benefits and how to file in every state,
aid and retraining programs for laid-off workers, AI exposure by job title, and career guides. It needs no account, reads public
data only, and never stores the résumé text it scores.

## Tools

| Tool | What it does |
|---|---|
| search_jobs | Current professional openings by role and place, newest first, with AI exposure and the employer's layoff notices |
| score_resume | Scores résumé text out of 100 with fixed rules; pass, partial or fail on eleven checks with the fix. Not stored |
| recent_layoff_notices | WARN and announced layoffs by employer or state |
| unemployment_benefits_by_state | The maximum weekly benefit, how to file and the source, for a state |
| laid_off_benefits_and_programs | Verified, open aid and retraining programs, state first |
| ai_exposure_for_job_title | How exposed a job title's tasks are to AI, with the source |
| find_career_guide | NextChapter's career guides that answer a question |

## Example prompts (for the reviewer)

1. "Find remote senior finance manager jobs."
2. "Check my résumé" (then paste a résumé).
3. "Has Comcast had layoffs in the last 90 days?"
4. "I was laid off in Texas. How much unemployment can I get and how do I file?"
5. "How exposed is a marketing manager's job to AI?"
6. "What retraining programs are there for laid-off workers in Ohio?"

## Notes for the reviewer

- No sign-in and no test account are needed.
- Searches are rate-limited per network; a reviewer will not hit the limit with normal testing.
- Links in answers point to NextChapter's public pages and carry `utm_source=nextchapter_mcp`.
