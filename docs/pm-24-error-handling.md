# PM-24 error handling and heuristic evaluation

Reviewed December 3, 2026 (Mountain Time) against [release 3fb0f9c](https://github.com/imsushi87/2026F-INTEX-Team-2-10/commit/3fb0f9c). Used the live custom domain for a read-only missing-page check, a local browser at 390 px for interaction tests, and two local app configurations to distinguish an inquiry write failure from a full database outage. Product owner acceptance is pending.

## Cases handled with a recovery path

| Case | Observed behavior | Usability principle |
| --- | --- | --- |
| Invalid inquiry email | The browser focused the error summary, showed a field-specific explanation, and marked the email field invalid. | Help users recognize, diagnose, and recover from errors. |
| Inquiry write fails while reads work | A simulated write failure returned 503. The browser kept the message and told the visitor to try again in a minute. | User control and freedom. The visitor can retry without retyping. |
| Leaflet fails to load | Blocking the map script displayed an unavailable notice and left location links usable. | Flexibility and efficiency of use. The list provides an alternate route to the same information. |
| Phone storage or offline setup fails | Blocking IndexedDB showed a Retry option. Restoring access and retrying opened sign-in. Rejecting service worker registration displayed that offline reopening was unavailable. | Visibility of system status. A field worker can tell whether the phone is ready for offline use. |
| Missing public page | The deployed page returned 404 with a plain-language heading and homepage and contact links. | Error recovery. Both destinations are visible. |
| Malformed field API request and unavailable database | The field API returned a JSON 400 for malformed JSON. With local PostgreSQL unreachable, the app health check remained 200 and database health returned 503 with an unreachable indicator. | Correct status lets the client distinguish a bad request and lets operators distinguish a running app from an unavailable database. |

## Failures without usable recovery

| Priority | Evidence and handling | Principle and impact | Suggested fix |
| --- | --- | --- | --- |
| High | With PostgreSQL unreachable, the shared published-text lookup failed before the public inquiry POST handler. A normal form POST returned the generic HTML 500, which did not carry the submitted answers. An unknown public URL also returned 500 during this outage. The global handler caught the error, but the inquiry recovery handler never ran. | Error recovery and user control. Visitors using the HTML-only form can lose their draft. The enhanced form can keep values in the page, but can only report that delivery could not be confirmed when it receives generic HTML. | Keep the inquiry POST and missing-page handler independent of the published-text database lookup. Use built-in text if published text cannot load and preserve the existing inquiry-specific 503 with form values. Verify both HTML and JSON responses during a simulated database outage. |
| Medium | A malformed consent preference cookie threw during decoding. The custom error template then failed because its page context was only partly initialized. The local development server returned the framework's diagnostic error page. | Error prevention and recovery. A nonessential preference can block page access, and the fallback offers no useful navigation. | Treat an unreadable preference as unset. Initialize the shared page context before parsing preferences and keep a minimal error page available if template rendering fails. |
| Medium | The generic error page suggested retrying but linked to the homepage and the contact form. During the simulated database outage, both paths returned a server error. | Help users recover from errors. The next action offered can lead directly back to the same problem. | Give service outages a direct email link that works independently of the database and a clear retry action for failed reads. |
| Medium | The deployed inquiry form uses the current RDS schema. A simulated lost response, verified during release testing, kept answers and pointed visitors to email. A manual resend can still duplicate an inquiry if the first write succeeded. | Error prevention. Visitors cannot tell whether resending is safe, and staff may receive two records. | Keep the current check-by-email message. Enable the optional submission token [migration](../database/002_inquiry_submission_token.sql) if the database owner later chooses to support duplicate-safe retries. |

Relevant implementation [public routes](../routes/public.js), [app middleware and error handler](../app.js), [inquiry recovery](../public/js/site.js), and [field storage and offline status](../public/field/field.js). Detailed field and inquiry browser checks used the local app. No production traffic was disrupted to simulate faults.
