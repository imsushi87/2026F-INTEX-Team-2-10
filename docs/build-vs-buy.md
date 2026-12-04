# Build, configure or buy: CRM, site management and email

For each of the three main parts of the system, this compares what we built with configuring an existing tool or buying a product, and recommends one. It helps SRCA decide what to keep, and what to switch if the custom system becomes hard to maintain.

**Prices** are approximate list prices as of December 2026, in US dollars per month. Vendors change prices and nonprofit discounts often: verify on each vendor's site before deciding.

## What SRCA needs (the fit criteria)

| Need | Why |
|---|---|
| **Offline field app integration** | Field entries recorded with no signal must land in the same system staff review |
| **Consent model** | A photo or story is public only while everyone in it (or a child's guardian) consents; withdrawal removes it at once |
| **Results from data** | Public figures come from approved field entries, not typed-in claims |
| **Single login with MFA and roles** | One staff account, authenticator-app MFA, Admin / Editor / Viewer |
| **Low bandwidth** | Pages must load on slow, expensive mobile data in the Solomon Islands (home page about 160 KB today) |

## 1. CRM (inquiries, donors, partners)

| | **Build (what we did)** | **Configure: HubSpot free CRM** | **Configure: Salesforce Nonprofit (Power of Us)** | **Buy: Bloomerang or Neon CRM** |
|---|---|---|---|---|
| Cost / month (approx.) | About $0 extra (runs on the same AWS servers and database, see [running-costs.md](running-costs.md)) | $0 for the free tier; paid tiers about $15 to $20 per seat | $0 for up to 10 donated licenses; setup by a partner often costs thousands one-off | About $100 to $250 depending on contacts |
| Maintainability | Needs a developer for changes; the code is documented and tested; admins manage staff themselves | Vendor maintains it; staff can change fields | Very flexible but complex; usually needs a trained admin or partner | Vendor maintains it; built for small nonprofits |
| Offline field app | Same database, built in | No; would need an integration to push entries in | Possible with custom development | No |
| Consent model | Built in (photo and story consent, guardians, withdrawal) | No; would be custom fields | Custom objects needed | No |
| Results from data | Built in (approved entries feed public figures) | No | Possible with reports, extra work | No |
| Single login, MFA, roles | Yes, one account for portal and field app | Separate login; MFA yes; roles on paid tiers | Separate login; MFA yes; strong roles | Separate login; MFA varies |
| Low bandwidth | Server-rendered, small pages | Heavy web app | Heavy web app | Heavy web app |

**Recommendation: keep the built CRM.** It is the only option that joins inquiries, field entries, consent and public results in one database with one login, and it costs nothing extra. If SRCA later runs real donor management (receipts, recurring gifts, campaigns), add **Salesforce Nonprofit (Power of Us)** for donors only, since 10 free licenses cover SRCA's staff, and keep field data and consent in this system. Export from our CRM with **Export CSV** to load it.

## 2. Site management (public website content)

| | **Build (what we did)** | **Configure: WordPress** | **Configure: Squarespace** | **Buy: Webflow** |
|---|---|---|---|---|
| Cost / month (approx.) | About $0 extra | Hosting about $5 to $30, plus plugins | About $16 to $50 | About $15 to $40 for a CMS site plan |
| Maintainability | Staff edit text, stories, projects and businesses in **Content**; drafts, publishing, version history; layout changes need a developer | Huge community; needs regular plugin and security updates or it gets hacked | Very easy, vendor maintains it | Easy for designers; vendor maintains it |
| Offline field app | Same database; approved entries flow onto the site and the Impact Map | No; separate system | No | No |
| Consent model | Built in; withdrawn consent takes items off the site at once | Manual | Manual | Manual |
| Results from data | Built in | Manual typing of figures | Manual | Manual |
| Single login, MFA, roles | Same staff account | Separate login; MFA by plugin | Separate login | Separate login |
| Low bandwidth | About 160 KB home page | Often 1 to 3 MB unless tuned | Often 2 MB or more | Often 1 MB or more |

**Recommendation: keep the built site management.** The public site's figures and stories come straight from approved field entries with consent checks, which none of the other tools can do without custom work, and it stays far lighter on mobile data. If SRCA wants a separate marketing page (for example an annual appeal), Squarespace is the easiest add-on, linking back to this site.

## 3. Email (automatic replies and staff notifications)

This is compared in detail in [email-setup.md](email-setup.md#build-vs-buy-email). Summary:

| | **Build on Amazon SES (what we did)** | **Configure: Gmail / Mailchimp** | **Buy: SendGrid (or Postmark, Mailgun)** |
|---|---|---|---|
| Cost / month (approx.) | About $0 to $1 ($0.10 per 1,000 emails) | Gmail free (not for automatic sending from an app); Mailchimp free up to 500 contacts, then about $13 to $20 | Free tier, then about $15 to $20 |
| Maintainability | Templates in code (developer to change); no password stored, sends with the server's AWS role | Easy editors; Mailchimp is for newsletters, not one-to-one replies | Nice dashboards; another account and API key to protect |
| Fit | Same AWS account; SPF, DKIM, DMARC on SRCA's domain; every email logged in `EMAILLOG` | Good for a newsletter later | Good, but adds a vendor |

**Recommendation: keep Amazon SES** for automatic emails. If SRCA starts a newsletter, use **Mailchimp's free plan** for that only (the inquiry form already records `NewsletterOptIn`), and keep staff replies in Gmail.

## Summary

| Area | Recommendation | Monthly cost (approx.) |
|---|---|---|
| CRM | Keep the built CRM; add Salesforce Nonprofit for donor management only if needed | $0 extra |
| Site management | Keep the built system | $0 extra |
| Email | Keep Amazon SES; Mailchimp free plan for a future newsletter | Under $1 |

The trade-off for all three: SRCA needs access to a developer for changes beyond content and staff management. The [runbook](runbook.md), this repository's README and the automated tests (`npm test`) are there to make that hand-over easier.
