# REL-04 demo and regression results

Reviewed December 3, 2026 (Mountain Time) against [release 3fb0f9c](https://github.com/imsushi87/2026F-INTEX-Team-2-10/commit/3fb0f9c). The [AWS deployment](https://github.com/imsushi87/2026F-INTEX-Team-2-10/actions/runs/47246757470) succeeded for that commit. Product owner acceptance is pending.

| Check | Result |
| --- | --- |
| Public inquiry through staff status | Passed on isolated PostgreSQL 16 with the same inquiry columns as the current RDS setup. The homepage linked to the form, the form submission redirected to the thank-you page, and exactly one inquiry was saved as New. A staff Editor authenticated with MFA, found the same inquiry in the list and detail view, and changed it to Contacted. The filtered list, saved status, and history all reflected the change. |
| Custom hostname and HTTPS | Passed against the deployed site. HTTP redirected to HTTPS with 301, HTTPS certificate verification passed, the public form returned 200, and the database health endpoint reported OK. The anonymous staff list request redirected to sign-in with 303. |
| Logout | Passed against the local app. Logout redirected to sign-in, the protected inquiry list required login again, and the previous session cookie was rejected. |
| Invalid input | An invalid email and missing contact consent returned 422 with field feedback, preserved the entered message, and left the inquiry count unchanged. An invalid staff inquiry ID returned 404. |
| Regression suite | 32 passed, 0 failed on a fresh PostgreSQL 16 database built from the repository SQL and seeded with test staff. |

## Reproduce the demo check

1. Follow the project setup using a disposable local database, run `npm run seed:staff`, and run `npm test`. The focused inquiry check also ran with the optional retry token column absent from the disposable database to match RDS.
2. From the public homepage, open Get Involved. Use a fictional donor with an email you can search for. Submit once with malformed email and missing contact consent to verify feedback, then complete a valid submission. Check the thank-you page and the matching New row in PostgreSQL.
3. Sign in as an Editor with MFA, search the staff list by email, open the inquiry, and set it to Contacted. Confirm the status in the filtered staff list and PostgreSQL status history. Sign out and revisit the staff list to confirm it redirects to login.
4. Check HTTP redirects, HTTPS, and `/health/db` on the live custom hostname.

## Remaining demo risks

- If the network drops before a visitor sees confirmation, the current form keeps their answers and offers an email link to check receipt. A manual resend can create a duplicate with the current RDS schema.
- Authenticated sign-in, status changes, and logout were exercised locally with test staff. Live checks covered the public site, database connectivity, and the staff sign-in redirect. The presentation account's live MFA and permissions still need a rehearsal with its account holder.
