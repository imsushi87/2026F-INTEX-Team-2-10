# Running costs

Every paid service the SRCA system uses, what it costs each month, and the accounts SRCA must own. Use it to budget and to check the AWS bill.

**About these numbers.** They are approximate on-demand prices for AWS region us-east-2 (Ohio) as of December 2026, from AWS's published price lists as we know them. We could not check live prices while writing this, so every AWS figure is marked *estimate; confirm against the IS 404 handoff PDF cost range* and against the [AWS Pricing Calculator](https://calculator.aws/). Instance sizes were not recorded in this repository, so the sizes below are assumptions: check them in the console (Beanstalk → `srca-env` → **Configuration** → *Capacity*; RDS → the instance → *Configuration*).

## 1. Monthly cost range

| Service | What it does | Assumption (low / high) | Low $/month | High $/month |
|---|---|---|---|---|
| EC2 instances (Elastic Beanstalk) | Run the Node.js app | 2 x t3.micro ($0.0104/hr) / 2 x t3.small ($0.0208/hr), always on | 15.20 | 30.40 |
| EBS disks for those instances | Each instance's 8 GB root disk (gp3, $0.08/GB) | 2 disks | 1.30 | 1.30 |
| Application Load Balancer | HTTPS, spreads traffic across instances | $0.0225/hr + 0.5 to 1 LCU ($0.008/LCU-hr) | 19.40 | 22.30 |
| Public IPv4 addresses | AWS charges $0.005/hr for each public IP | 2 (load balancer only) / 4 (load balancer + instances) | 7.30 | 14.60 |
| RDS PostgreSQL | The database | db.t4g.micro single-AZ ($0.016/hr) / db.t3.micro Multi-AZ ($0.036/hr) | 11.70 | 26.30 |
| RDS storage and backups | 20 GB gp2/gp3 ($0.115/GB); automated backups free up to the database size; extra snapshots $0.095/GB | 20 GB / 20 GB Multi-AZ + a few manual snapshots | 2.30 | 5.60 |
| Secrets Manager | Holds `DB_USER`, `DB_PASSWORD`, `SESSION_SECRET` (and later the `srca_app` password) | 1 secret / 4 secrets at $0.40 each; API calls $0.05 per 10,000 (pennies) | 0.40 | 1.65 |
| Route 53 | DNS for SRCA's own domain | None today (class DNS) / 1 hosted zone $0.50 + queries | 0.00 | 0.60 |
| Domain name | SRCA's own web address | Class subdomain today / own `.org` domain about $12 to $15 a year | 0.00 | 1.25 |
| ACM certificate | HTTPS certificate on the load balancer | Free with the load balancer | 0.00 | 0.00 |
| S3 deploy bucket (`srca-2-10-deploy`) | Stores each deploy package | A few hundred MB at $0.023/GB | 0.05 | 0.20 |
| Amazon SES | Auto-replies, assignment and reminder emails | $0.10 per 1,000 emails; about 3 emails per inquiry ([email-setup.md](email-setup.md)) | 0.05 | 0.20 |
| Data transfer out | Pages and photos sent to visitors | First 100 GB a month free; then $0.09/GB. The home page is about 160 KB, so 100 GB is roughly 600,000 page views | 0.00 | 1.00 |
| CloudWatch | Health metrics and logs | Basic metrics free / log streaming $0.50/GB ingested | 0.00 | 1.00 |
| Elastic Beanstalk itself | Manages the servers | No charge (you pay only for the resources above) | 0.00 | 0.00 |
| **Total AWS** | | | **about $58** | **about $106** |

*All rows except Domain name: estimate; confirm against the IS 404 handoff PDF cost range.*

### Free services

| Service | Cost | Notes |
|---|---|---|
| GitHub (repository and Actions) | Free | Free plan covers a small private repo; Actions minutes are well within the free allowance for these deploys |
| Leaflet + OpenStreetMap map tiles | Free | Must follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/): show the attribution (the map does), send a Referer (the site does), and no heavy or bulk use. If traffic grows a lot, switch to a paid tile provider (about $0 to $50 a month) |
| Authenticator apps for MFA | Free | Codes are made in the app (`services/totp.js`); no SMS costs |
| Gmail (`solomonriseandcare@gmail.com`) | Free | Receives replies to automatic emails. Google Workspace (about $7 per user per month) is optional |
| AI features | $0 today | Not built in this release; planned at about $1 a month ([ai-plan.md](ai-plan.md)) |

## 2. Ways to spend less

- **AWS Free Tier or credits.** New AWS accounts get credits or free-tier hours that can cover much of the first months. Check the account's *Billing → Free Tier* page.
- **Nonprofit credits.** AWS offers credits to eligible nonprofits (AWS Nonprofit Credit Program, through TechSoup). Worth applying once SRCA has its own account.
- **One instance instead of two.** Saves about $8 to $15 a month, but a single failure takes the site down until AWS replaces the instance.
- **Graviton instances** (t4g instead of t3) are about 20% cheaper for the same size.
- **Budget alarm.** Billing → *Budgets* → create a monthly budget (for example $120) that emails the treasurer at 80%.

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
