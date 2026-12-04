# Running costs

Every paid service the SRCA system uses, what it costs each month, and the accounts SRCA must own. Use it to budget and to check the AWS bill.

**About these numbers.** They are on-demand list prices for AWS region us-east-2 (Ohio) as of December 2026, for the sizes the live site runs on. They match the cost estimate in the IS 404 handoff PDF. Check the [AWS Pricing Calculator](https://calculator.aws/) before budgeting.

## 1. Monthly cost range

| Service | What it does | Assumption | Low $/month | High $/month |
|---|---|---|---|---|
| NAT gateway (1) | Lets the private app servers reach AWS services and install packages | $0.045/hr + $0.045/GB processed | 32.85 | 40.00 |
| Application Load Balancer | HTTPS, spreads traffic across servers | $0.0225/hr + light use | 18.00 | 25.00 |
| EC2 t4g.small (Elastic Beanstalk) | Runs the Node.js app | 1 server always on; high = Auto Scaling at 2 | 12.26 | 24.53 |
| RDS PostgreSQL db.t4g.micro | The database, Single-AZ | $0.016/hr | 11.68 | 11.68 |
| Public IPv4 addresses (3) | 2 for the load balancer, 1 for the NAT gateway | $0.005/hr each | 10.95 | 10.95 |
| RDS storage | 20 GB gp3 | High = grown to 50 GB | 2.30 | 5.75 |
| Everything else | Secrets Manager, S3, SES email, CloudWatch, backups, data transfer, AI | Light use; AI is about $2 to $15 ([ai-features.md](ai-features.md)) | 1.52 | 16.95 |
| **Total AWS** | | | **$89.56** | **$134.86** |

For SRCA's own account, add Route 53 ($0.50 a month) and a `.org` domain (about $15 a year). Elastic Beanstalk itself and the HTTPS certificate are free.

### Free services

| Service | Cost | Notes |
|---|---|---|
| GitHub (repository and Actions) | Free | Free plan covers a small private repo; Actions minutes are well within the free allowance for these deploys |
| Leaflet + OpenStreetMap map tiles | Free | Must follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/): show the attribution (the map does), send a Referer (the site does), and no heavy or bulk use. If traffic grows a lot, switch to a paid tile provider (about $0 to $50 a month) |
| Authenticator apps for MFA | Free | Codes are made in the app (`services/totp.js`); no SMS costs |
| Gmail (`solomonriseandcare@gmail.com`) | Free | Receives replies to automatic emails. Google Workspace (about $7 per user per month) is optional |

## 2. Ways to spend less

- **AWS Free Tier or credits.** New AWS accounts get credits or free-tier hours that can cover much of the first months. Check the account's *Billing → Free Tier* page.
- **Nonprofit credits.** AWS offers credits to eligible nonprofits (AWS Nonprofit Credit Program, through TechSoup). Worth applying once SRCA has its own account.
- **Budget alarm.** Billing → *Budgets* → create a monthly budget (for example $140) that emails the treasurer at 80%.

## 3. SRCA should own every account

Today the system runs in the student team's class AWS account on a class subdomain (`srca.2-10.is404.net`). For the long term **SRCA must own all accounts and domains**, so access never depends on a student or a course.

Ownership transfer checklist:

| # | Item | What to do | Done by | Date |
|---|---|---|---|---|
| 1 | AWS account | Create an AWS account in SRCA's name with an SRCA email (not a personal one). Turn on MFA for the **root user**, store the root password and MFA recovery codes somewhere safe, and create named IAM users or IAM Identity Center logins for daily work. Rebuild or migrate the environment (Beanstalk, RDS snapshot, Secrets Manager, SES identity, IAM roles from the runbook) into it | ____________ | ________ |
| 2 | Billing | Add SRCA's payment card and the budget alarm above | ____________ | ________ |
| 3 | GitHub repository | Transfer the repository to an SRCA GitHub organisation (Settings → *Transfer ownership*). Add at least two SRCA owners. Update the OIDC trust policy of the deploy role to the new repository name | ____________ | ________ |
| 4 | Domain registrar | Register SRCA's own domain (about $12 to $15 a year) in SRCA's name with auto-renew on. Point it at the load balancer (Route 53 hosted zone $0.50 a month, or the registrar's DNS) and request a new ACM certificate for it | ____________ | ________ |
| 5 | SES identity | Verify the new domain in SES (DKIM, SPF, DMARC as in [email-setup.md](email-setup.md)), request production access, and update `EMAIL_FROM` | ____________ | ________ |
| 6 | Gmail | Make sure SRCA controls the password and 2-step verification for `solomonriseandcare@gmail.com` and at least two staff have recovery access | ____________ | ________ |
| 7 | Secrets | Create new secrets in SRCA's account (new DB password, new `SESSION_SECRET`); never reuse the student account's values | ____________ | ________ |
| 8 | Staff portal | Make sure at least two SRCA staff are Admins and remove student accounts (**Staff → Manage → Remove access**) | ____________ | ________ |
