# AI-assisted features: setup, data, cost and accuracy

Client requirement: *AI should save SRCA's small staff time, with a person approving anything that goes out.*

| Feature | Where | What the AI does | What a person does |
|---|---|---|---|
| Inquiry triage | Inquiry page → **AI triage** | Suggests type, main pillar, likely value (Low/Medium/High), spam, and an owner | Keeps or changes each value and saves. The choice updates the inquiry and is logged (`AIOVERRIDE`) to measure accuracy |
| Draft replies | Inquiry page → **Reply** | Writes a first reply (`INQUIRY.AIDraftReply`) | Edits it, ticks *I've read and edited this reply*, presses **Send**. Nothing is ever sent automatically |
| Donor updates | **Donor updates** tab | Writes a newsletter draft from the approved field entries and consented stories of a period | Checks it (every figure links to its field entry), edits, **Approves**, copies it into the newsletter, marks it sent |
| Accuracy | **AI** tab | Shows accuracy from staff reviews, and runs the 36-inquiry test | Admins press **Run accuracy test** |

Triage and a draft reply are made in the background as soon as an inquiry arrives, so they are ready when staff open it. Staff can press **Ask again** / **Write a new draft** at any time.

Code: `services/ai/` (`client.js` is the only file that calls the AI; `privacy.js` strips personal data; `triage.js`, `replies.js`, `donor-updates.js`, `eval.js`), `routes/admin-ai.js`, views `admin/inquiry.ejs`, `admin/donor-updates.ejs`, `admin/ai.ejs`. Routing rules: `data/ai-routing.js`. Tests: `test/ai.test.js`.

## Which AI service

**Claude Opus 5.5 (Anthropic) on Amazon Bedrock**, called from region **us-east-2**, either through Bedrock's Messages API endpoint (`bedrock-mantle.us-east-2.api.aws`) or through InvokeModel with a US inference profile (`us.anthropic.claude-opus-5-5`), depending on `AI_MODEL`.

Why: it runs inside SR&C's own AWS account and region, next to the rest of the site, and is billed on the same AWS bill. The Beanstalk instance role signs each request, so there is no API key to store or leak. Under Bedrock's terms the prompts are not used to train models, and Anthropic staff have no access to the inference infrastructure.

The model is one setting (`AI_MODEL`), so SR&C can switch to a cheaper model (for example Claude Haiku) without code changes.

## What data the AI receives (and what it never gets)

| Feature | Sent to the AI | Never sent |
|---|---|---|
| Triage, draft reply | The inquiry message after scrubbing; form choices (type, organization name and type, role, program, country, giving range, ways to help, interests); for triage, the routing descriptions in `data/ai-routing.js` | Email, phone, last name. The first name is replaced by `{{first_name}}` and filled back in on our server |
| Donor update | Totals and per-site numbers from **approved** field entries (`ENTRYMETRIC`), project/business names, pillars; published stories whose consent is complete and not withdrawn, with each consenting person's and guardian's name replaced | Photos (no feature reads `PHOTO`), field entry notes (they name families), GPS points, who recorded an entry, any pending or rejected entry |

The scrubber (`services/ai/privacy.js`) also removes emails, phone numbers, long ID-like numbers, titles with names ("Mrs Kana") and people named by relationship ("my cousin Mary Tome"). Free text can never be cleaned perfectly, which is one more reason a person reviews every output. The test suite checks the exact text sent to the AI for each feature.

The inquiry text is treated as untrusted: the AI's answer is constrained to a JSON schema, re-checked in code (only known types, pillars, values and owners are used), and can never trigger an action. Prompt injection in a message can at worst produce a bad suggestion that staff see and fix.

## How it behaves when the AI is unavailable

- **AI off** (no `AI_MODEL`): triage uses keyword and form rules (`rulesTriage`), replies use a template per inquiry type, donor updates use a plain template built from the same linked figures. Pages say "Rules (AI unavailable)" or "template".
- **AI fails** (no access, SCP/IAM denied, throttling, timeout after 40 s, invalid answer): the same fallbacks are used for that request, the error is shown on the **AI** tab and written to `web.stdout.log`, and the server stops calling the AI for 5 minutes so pages stay fast.
- **Daily cap**: at most `AI_DAILY_LIMIT` calls per server per day (default 150), then fallbacks until midnight UTC.
- Saving an inquiry never waits for the AI. If the AI is down, the visitor sees no difference.

## Monthly cost

Estimate at Anthropic's list price for Claude Opus 5.5 ($4 per million input tokens, $20 per million output tokens) plus Bedrock's 10% regional-endpoint premium ($4.40 / $22). Verify in the AWS Pricing Calculator; Bedrock bills it as "Amazon Bedrock" usage on the AWS bill.

| Call | Tokens in / out (approx.) | Cost each |
|---|---|---|
| Triage | 1,000 / 400 | $0.013 |
| Draft reply | 900 / 600 | $0.017 |
| Donor update | 1,500 / 2,000 | $0.05 |
| Accuracy test run (36 triage calls) | | $0.47 |

| Scenario | Assumptions | Per month |
|---|---|---|
| Low | 50 inquiries, 2 donor updates | about **$2** |
| Expected | 120 inquiries (half re-drafted once), 4 donor updates | about **$5** |
| High | 300 inquiries, many re-drafts, 8 donor updates | about **$15** |
| Hard ceiling | the daily cap of 150 calls every day | about $80 |

The existing $10 AWS Budget alert covers the expected case. Switching `AI_MODEL` to Claude Haiku 5.5 would cut these by about 95%.

## Setup on AWS (about 15 minutes)

1. **Database (once, on RDS)**, from the CloudShell VPC environment as in the runbook:
   ```
   psql "host=<RDS endpoint> dbname=srca user=<user> sslmode=require" -f database/004_ai_features.sql
   ```
   Adds the triage columns and the `AIOVERRIDE` table. Safe to run twice. Until it runs, triage is hidden; replies and donor updates already work.
2. **Model access**: Amazon Bedrock console, region **US East (Ohio) us-east-2** → *Model access* (or *Model catalog*) → **Claude Opus 5.5** → request or enable access (Anthropic models may ask for a short use-case form the first time). If Opus 5.5 access isn't granted in time, use `anthropic.claude-opus-4-8`, which is open to all Bedrock customers.
3. **Permission for the site**: IAM → Roles → `srca-beanstalk-ec2-role` → *Add permissions* → *Create inline policy* → JSON → name it `srca-bedrock-ai`. The first statement covers the Messages API (`anthropic.…` model IDs); the second covers InvokeModel through a US or global inference profile (`us.anthropic.…` / `global.anthropic.…`), which can run the request in another region, so it has no region condition:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "ClaudeOnBedrockMessagesApi",
         "Effect": "Allow",
         "Action": "bedrock-mantle:CreateInference",
         "Resource": "*",
         "Condition": { "StringEquals": { "aws:RequestedRegion": "us-east-2" } }
       },
       {
         "Sid": "ClaudeOnBedrockInferenceProfiles",
         "Effect": "Allow",
         "Action": "bedrock:InvokeModel",
         "Resource": [
           "arn:aws:bedrock:*:*:inference-profile/*anthropic.claude-*",
           "arn:aws:bedrock:*::foundation-model/anthropic.claude-*"
         ]
       }
     ]
   }
   ```
4. **Turn it on**: Beanstalk → `srca-env` → Configuration → Updates, monitoring and logging → Environment properties: `AI_MODEL` = `anthropic.claude-opus-5-5` (optional: `AI_REGION` = `us-east-2`, `AI_DAILY_LIMIT` = `150`). Apply.

   **Which model ID.** The app picks the Bedrock API from the ID: `anthropic.claude-opus-5-5` uses the Messages API (bedrock-mantle); an ID starting `us.` or `global.` uses InvokeModel (bedrock-runtime) through that inference profile. In the class account (Dec 2026) the Messages API answered `404 model does not exist` for both Opus 5.5 and Opus 4.8, so use `us.anthropic.claude-opus-5-5` (stays in US regions), or `global.anthropic.claude-opus-5-5` if the US profile is refused. A profile may run a request in us-east-1 or us-west-2; if the organization's SCP blocks those regions the call fails with `AccessDenied`, which the AI tab shows.
5. **Check**: sign in as an Admin → **AI** tab → **Run accuracy test**. After about a minute the page shows the model, the results and "AI answered 36". If it shows `AccessDenied`, the IAM policy or the organization's SCP is blocking Bedrock in us-east-2 (ask the account owner to allow `bedrock-mantle:*` there; don't change the SCP yourself). If it says the model isn't available, repeat step 2 or switch `AI_MODEL`.

To turn the AI off at any time, remove `AI_MODEL`. Everything keeps working with rules and templates.

## Accuracy test

`data/ai-eval-inquiries.js` holds 36 realistic inquiries (8 donors, 5 funders, 5 universities, 4 businesses, 4 volunteers, 3 other, 6 spam, 1 privacy case), each with the answer a careful staff member would give for all five fields. They include hard cases on purpose: the wrong type picked on the form (6 cases, plus spam sent under a real-looking type), gifts that cross the $25,000 routing line, polite-sounding spam, and messages with phone numbers, emails and relatives' names.

Run it with **AI → Run accuracy test** on the live site (uses the real model) or `npm run ai:eval` on a laptop. It sends each inquiry through the same privacy scrub and AI call as a live inquiry.

### Results

**Rules fallback (AI off), 4 Dec 2026**, 36 inquiries:

| Field | Correct |
|---|---|
| Type | 31/36 (86.1%) |
| Pillar | 30/36 (83.3%) |
| Likely value | 33/36 (91.7%) |
| Spam | 35/36 (97.2%) |
| Owner | 33/36 (91.7%) |
| All five right | 22/36 (61.1%) |

Privacy check: no email or phone number reached the AI input in any of the 36.

**Live site, 3–4 Dec 2026 (class AWS account)**: the setup steps above were completed (migration, IAM policy, `AI_MODEL`), and the test ran on the live site with each model below. Bedrock refused every call, so the AI answered 0 of 36 and the rules fallback answered all 36, with exactly the table above. The privacy check passed on every run.

| `AI_MODEL` | Bedrock's answer | Meaning |
|---|---|---|
| `anthropic.claude-opus-5-5`, `anthropic.claude-opus-4-8` (Messages API) | 404 model does not exist | Not offered to this account on that endpoint |
| `us.` / `global.anthropic.claude-opus-5-5`, `us.anthropic.claude-opus-4-8` | 403 not available for this account | AWS has not opened these models to the account |
| `us.anthropic.claude-sonnet-4-5-20250929-v1:0`, `us.anthropic.claude-haiku-4-5-20251001-v1:0` | 429 too many tokens per day, on the first call | The account's daily token quota for these models is zero or near zero |

None of these was an IAM or SCP denial: each request reached Bedrock. To turn the AI on in SRCA's own account: ask AWS (Service Quotas → Amazon Bedrock, or AWS Support) to raise the daily token quota for the chosen model, or for access to Claude Opus 5.5, then set `AI_MODEL` and press **Run accuracy test**. Paste that table here. Until then the site works as designed on rules and templates, and the 36-inquiry results above are its measured accuracy.

In live use, the **AI** tab also shows accuracy from real staff reviews: for each field, how often staff kept the suggestion (`AIOVERRIDE`, latest review per inquiry), split by AI and Rules.
