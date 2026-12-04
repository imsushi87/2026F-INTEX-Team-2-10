# Automatic emails: setup and runbook

The CRM sends three emails on its own (client requirements):

| Email | When | To | EMAILLOG type |
|---|---|---|---|
| Auto-reply | Someone sends the Get Involved / Contact form | The person who sent it | `Auto-reply` |
| Assignment | A staff member assigns an inquiry to someone else | The new owner | `Owner notification` |
| No-response reminder | An inquiry has had no staff response for more than 5 business days (same rule as the dashboard's "Needs a reply" card) | Its owner, or every active Admin if nobody owns it | `Overdue reminder` |

How it behaves:

- Mail goes through **Amazon SES in us-east-2**, sent with the Beanstalk instance role (no SMTP password stored anywhere).
- Emails never delay or break a page. If SES is down or not set up, the inquiry is still saved, staff still see it in the CRM, and the error is written to `web.stdout.log`.
- Auto-replies never repeat the visitor's message, and an address gets at most one auto-reply a day, so the public form can't be used to send spam to someone else. Bots caught by the honeypot get nothing.
- Reminders are checked every hour, sent **once per inquiry**, and grouped into one email per person. A database lock means only one server sends them, even with two instances.
- "Staff response" means the inquiry's status moved on from New, or someone clicked **I've replied** (the `FirstResponseDate` column).
- Spam-flagged and archived inquiries get no reminders.

Code: `services/email.js` (sending), `services/notifications.js` (the three emails), tests in `test/email.test.js`.

## Environment properties

Beanstalk → `srca-env` → **Configuration** → **Updates, monitoring, and logging** → *Environment properties*:

| Name | Value | Notes |
|---|---|---|
| `EMAIL_FROM` | `Solomon Rise & Care <no-reply@srca.2-10.is404.net>` | **Emails stay off until this is set.** Must be on the verified SES domain. |
| `EMAIL_REPLY_TO` | `solomonriseandcare@gmail.com` | Optional. Where replies go. Defaults to the office email in `data/site.js`. |
| `SITE_URL` | `https://srca.2-10.is404.net` | Optional. Used for the staff links in emails. |
| `SES_REGION` | `us-east-2` | Optional (default). |
| `EMAIL_TRANSPORT` | `log` | Laptops only: prints emails to the console instead of sending. Leave unset on AWS. |

## One-time setup (about 20 minutes, plus DNS wait)

### 1. Database change (once, on RDS)

Allows EMAILLOG to record reminders. Until it runs, auto-replies and assignment emails work and reminders are skipped (one warning in the log).

From the CloudShell VPC environment, as in the runbook:

```
psql "host=<RDS endpoint> dbname=srca user=<user> sslmode=require" -f database/003_email_overdue_reminder.sql
```

It is safe to run twice.

### 2. Verify the domain in SES

SES console (region **us-east-2**) → **Configuration: Identities** → **Create identity** → *Domain* → `srca.2-10.is404.net`.

- Tick **Use a custom MAIL FROM domain** → `mail.srca.2-10.is404.net` (needed so SPF lines up with the From address). Behavior on MX failure: *Use default MAIL FROM domain*.
- Identity type: **Easy DKIM**, RSA 2048-bit, *Enabled*.
- Create. SES then shows the DNS records below with real values.

### 3. DNS records (class portal dns.is404.net)

| Purpose | Type | Name | Value |
|---|---|---|---|
| DKIM (3 records) | CNAME | `<token1>._domainkey.srca.2-10.is404.net` | `<token1>.dkim.amazonses.com` |
|  | CNAME | `<token2>._domainkey.srca.2-10.is404.net` | `<token2>.dkim.amazonses.com` |
|  | CNAME | `<token3>._domainkey.srca.2-10.is404.net` | `<token3>.dkim.amazonses.com` |
| MAIL FROM (bounces) | MX | `mail.srca.2-10.is404.net` | `10 feedback-smtp.us-east-2.amazonses.com` |
| SPF | TXT | `mail.srca.2-10.is404.net` | `"v=spf1 include:amazonses.com ~all"` |
| DMARC | TXT | `_dmarc.srca.2-10.is404.net` | `"v=DMARC1; p=none; rua=mailto:solomonriseandcare@gmail.com"` |

Copy the three DKIM tokens from the SES identity page (**Publish DNS records**). SES checks for about 72 hours; it is usually verified within minutes. Once mail has been arriving cleanly for a couple of weeks, raise DMARC to `p=quarantine`.

### 4. Let the app send

IAM → Roles → `srca-beanstalk-ec2-role` → **Add permissions** → *Create inline policy* → JSON, name `srca-send-email`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "ses:SendEmail",
    "Resource": "arn:aws:ses:us-east-2:896305835279:identity/srca.2-10.is404.net",
    "Condition": { "StringEquals": { "ses:FromAddress": "no-reply@srca.2-10.is404.net" } }
  }]
}
```

Least privilege: the app can send only as `no-reply@` from SRCA's domain.

> SES checks every identity a message uses. While the account is in the sandbox, each recipient is also an identity, so add `"arn:aws:ses:us-east-2:896305835279:identity/*"` to `Resource` while testing, then remove it after production access.

### 5. Sandbox and production access

New SES accounts are in the **sandbox**: mail only goes to addresses you verified (Identities → Create identity → *Email address*), at most 200 a day. Fine for the demo: verify the inbox you will submit the form with and the staff inboxes.

For real use: SES → **Account dashboard** → **Request production access**. Mail type *Transactional*; describe it as "auto-replies to people who submit our contact form and notifications to our staff; no marketing; bounces and complaints go to the account suppression list". AWS usually answers within a day.

### 6. Turn it on and test

1. Set `EMAIL_FROM` (Beanstalk restarts the app).
2. Send the inquiry form with a verified address: the auto-reply arrives within a few seconds.
3. In the CRM, assign that inquiry to another staff member: they get an email with a link.
4. In Gmail, **Show original** on the auto-reply should show `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.
5. Reminders: the first check runs a minute after start-up. Sample inquiries already older than 5 business days get one reminder each.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Log says `Emails are off (set EMAIL_FROM…)` | Property missing | Set `EMAIL_FROM` |
| `[email] … failed: … not authorized to perform: ses:SendEmail` | IAM policy missing, or sandbox recipient not allowed | Step 4 |
| `… Email address is not verified` | Sandbox, recipient not verified | Verify the recipient, or request production access (step 5) |
| `Overdue reminders are off until …003…` | Database change not applied | Step 1 |
| Emails land in spam | DKIM or SPF not verified yet | Check the identity status in SES, then the DNS records |

What was sent is in EMAILLOG: `SELECT * FROM emaillog ORDER BY emaillogid DESC LIMIT 20;`

## Cost

SES pay-as-you-go is about **$0.10 per 1,000 emails** (us-east-2, check the [pricing page](https://aws.amazon.com/ses/pricing/)). SRCA sends roughly 3 emails per inquiry, so even 500 inquiries a month is about $0.15. No other paid service is added.

## Build vs. buy (email)

| Option | Monthly cost | Fit |
|---|---|---|
| **Build on Amazon SES (chosen)** | ~$0 to $1 | Same AWS account and region as the site, no extra login or vendor, sends with the instance role (no stored password). Templates live in the code, so changes need a developer. |
| Configure a transactional email service (SendGrid, Postmark, Mailgun) | Free tier, then about $15 to $20 | Nicer dashboards and template editors, but another account, API key to protect and vendor for SRCA to own. |
| Buy a CRM with email built in (HubSpot, Salesforce Nonprofit) | Free to $50+ per user | Email comes with the CRM, but replaces the custom CRM and puts donor data in a third-party system. |

Recommendation: SES. At SRCA's volume it is essentially free, it adds nothing new to own, and it meets the SPF, DKIM and DMARC requirement with the domain SRCA already controls.
