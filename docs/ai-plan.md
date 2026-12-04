# AI features: why they are not in this release, and the plan to add them

This explains why the AI features in the brief (inquiry triage, draft replies, donor updates from field data) were left out of this release, and gives a design SRCA or a future team can build safely.

## 1. What happened (a changed requirement)

The brief asked for AI help with three jobs: sorting new inquiries, drafting replies, and writing donor updates from field data. **None of these are built in this release.** We dropped them on purpose; it was not an accident.

Why:

- **Small team, one week.** We put the time into the parts SRCA cannot work without: the offline field app, consent for photos and stories (including guardians for children), the CRM with MFA and roles, and site management.
- **The safe version needs review screens.** SRCA's rules say a person approves every message before it is sent and beneficiaries' personal information is never shared. A safe AI feature therefore needs screens to review, edit, approve and log overrides. A rushed version without them would be riskier than having no AI at all.
- **The database is ready.** The approved schema already has the columns and tables the AI features will use (section 4), so adding them later needs no database redesign.

The privacy policy already says so: "We do not currently send your information to any AI service" and that the policy will be updated before any AI tool is added (`views/privacy.ejs`).

**Separate from this:** the team did use AI coding assistants to help **build** the project. That is covered in the team's AI disclosure submitted with the project. It has nothing to do with features inside the app: the running site sends no data to any AI service.

## 2. Which service to use

| Option | Model | Why |
|---|---|---|
| **Anthropic Claude API (recommended to start)** | A Haiku-class model (currently `claude-haiku-5-5`) for triage; a Sonnet-class model (currently `claude-sonnet-5-5`) for draft replies and donor updates | Simple API, official Node SDK (`@anthropic-ai/sdk`), cheap at SRCA's volume. Needs one more account and API key (store it in Secrets Manager) |
| Amazon Bedrock (Claude models) | Same model families through AWS | Stays inside SRCA's AWS account and bill; the app can use its instance role instead of an API key. Prices are set by AWS and differ a little from Anthropic's |

Either works. Pick Bedrock if SRCA wants everything on one AWS bill; pick the Claude API if Bedrock access is not set up. Check current model names before building, as they change.

## 3. Exactly what data is sent

| Feature | Sent to the AI | Never sent |
|---|---|---|
| Inquiry triage | Inquiry type the person chose, their message text, organisation name and type, country; the list of SRCA inquiry types, pillars and active staff roles (not names) | Name, email, phone, notes, other inquiries |
| Draft reply | The same as triage plus the person's **first name** (so the reply can greet them), the staff member's chosen status, and SRCA's standard reply wording | Email, phone, giving range, internal notes |
| Donor update | **Approved** field entry figures already aggregated by project and pillar (for example "Education: 340 students served, Oct 2026") and the text of **published stories whose consent is current** | Any beneficiary's name, any photo, consent records, guardian names, unapproved or rejected entries, GPS points |

Rules for whoever builds it:

- Strip email addresses and phone numbers from message text before sending (people sometimes type them in the message).
- Never send photos.
- Turn off any provider setting that lets them train on SRCA's data (the Claude API and Bedrock do not train on API data by default; confirm at build time).
- Update the privacy policy before switching it on.

## 4. Where results are stored

The columns already exist on `INQUIRY` in `database/srca_create.sql`:

| Column | Holds |
|---|---|
| `AISuggestedTypeID` | Suggested inquiry type (foreign key to `INQUIRYTYPE`) |
| `AISuggestedPillarID` | Suggested pillar (foreign key to `PILLAR`) |
| `AILikelyValue` | `Low`, `Medium` or `High` (CHECK constraint) |
| `AISuggestedOwnerStaffID` | Suggested owner (foreign key to `STAFFUSER`) |
| `AIOverridden` | TRUE when staff changed the suggestion |
| `OverriddenByStaffID` | Who overrode it (required when `AIOverridden` is TRUE, by a CHECK constraint) |
| `AIDraftReply` | The draft reply text, for staff to edit |
| `ReplySentDate`, `ReplySentByStaffID` | When and by whom the approved reply was sent |

Spam suggestions use the existing `SpamFlag` only after a person confirms; until then the suggestion is shown as a hint.

Donor updates use the existing tables:

- `DONORUPDATE`: `PeriodStart`, `PeriodEnd`, `DraftText`, `Status` (`Draft`, `Approved`, `Sent`), `ApprovedByStaffID`, `ApprovedDate`. A CHECK constraint already prevents `Approved` or `Sent` without an approver and date.
- `DONORUPDATESOURCE`: one row per `FieldEntryID` used, so every sentence can be traced to approved data.

## 5. Human approval (nothing is automatic)

- **Triage** shows as suggestions on the inquiry page ("Suggested: University partnership, Education, High"). Staff accept or change them. Changing one sets `AIOverridden = TRUE` and `OverriddenByStaffID`, and writes an `AUDITLOG` row.
- **Draft replies** appear in an editable box. Nothing is sent until a staff member clicks a send button; the app records `ReplySentDate` and `ReplySentByStaffID`.
- **Donor updates** are created as `Draft`. An Editor or Admin reads them against the source entries, edits, and approves. Only then can they be sent.
- Override counts are the accuracy measure (section 8): if staff override more than about 1 in 4 suggestions, the prompt or model needs work.

## 6. Estimated monthly cost (estimate)

Prices from Anthropic's published list as of December 2026 (per 1 million tokens): Haiku-class `claude-haiku-5-5` $0.10 input / $0.50 output; Sonnet-class `claude-sonnet-5-5` $2 input / $10 output. Verify on the pricing page before building; Bedrock prices differ slightly.

| Feature | Volume assumption | Tokens | Monthly cost |
|---|---|---|---|
| Triage (Haiku-class) | 100 inquiries x 1,500 input + 300 output | 150,000 in, 30,000 out | 0.15 x $0.10 + 0.03 x $0.50 = **about $0.03** |
| Draft replies (Sonnet-class) | 100 x 2,000 input + 400 output | 200,000 in, 40,000 out | 0.2 x $2 + 0.04 x $10 = **about $0.80** |
| Donor update (Sonnet-class) | 1 per month x 10,000 input + 1,500 output, 3 redrafts | 30,000 in, 4,500 out | 0.03 x $2 + 0.0045 x $10 = **about $0.11** |
| **Total** | | | **about $1 a month** |

Even at 10 times the volume (1,000 inquiries a month) it stays around $10. Set a monthly spending limit in the provider console (for example $20) so a bug cannot run up a bill.

## 7. If the AI service is down

- The inquiry form saves exactly as it does today. The AI call runs **after** the inquiry is saved, in the background, with a short timeout (for example 10 seconds), the same way auto-reply emails work now.
- If the call fails, the AI columns stay empty and staff sort the inquiry by hand, as they do today. The error goes to the server log.
- The AI service can never block or slow the public form, and the CRM works fully without it.
- A small "Suggest again" button can retry later.

## 8. Accuracy test plan (before switching it on)

1. **Build a test set of at least 30 realistic inquiries.** The populate script has only 5 sample inquiries (`database/srca_populate.sql`), so add at least 25 more: a mix of donors, universities, businesses, volunteers, media and spam, across all three pillars, some short, some vague, some with typos, and a few in Solomon Islands Pijin. SRCA staff label each one with the right type, pillar and value, and whether it is spam. Keep the set in the repository (no real people's data).
2. **Run the triage on all of them** and compare with the labels.
3. **Measure:**

| Metric | How | Target to switch on |
|---|---|---|
| Type accuracy | Suggested type = label, divided by total | 85% or better |
| Pillar accuracy | Suggested pillar = label (ignore inquiries with no pillar) | 80% or better |
| Spam precision | Of those flagged spam, how many really are | 95% or better (a real donor marked spam is costly) |
| Spam recall | Of real spam, how many were flagged | 80% or better |
| Draft reply quality | Two staff rate each draft: send as is / small edits / rewrite | 70% "send as is" or "small edits"; zero with wrong facts |

4. **After launch,** track the override rate (`AIOverridden`) each month. Re-run the test set whenever the prompt or model changes.
5. **Donor updates:** check every number in a draft against `DONORUPDATESOURCE`. Any figure that is not in an approved entry fails the test.
