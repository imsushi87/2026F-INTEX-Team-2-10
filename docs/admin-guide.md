# SRCA staff guide

How to use the SRCA staff portal day to day, written for SRCA staff (no technical knowledge needed). Button and page names in **bold** match what you see on screen.

The portal is at **https://srca.2-10.is404.net/admin**. The field app for phones is at **/field** (see the README section "How the field app works offline").

## 1. Signing in

You need your email, your password and an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy or 1Password all work, and they are free).

**First time (or after an Admin resets your codes):**

1. Go to `/admin/login`, enter your **Email** and **Password**, then **Continue**.
2. The **Set up sign-in codes** page shows a QR code. In your authenticator app, add an account and scan it. If you can't scan, open **Can't scan? Enter this key instead** and type the key.
3. Type the 6-digit code the app shows and click **Finish and sign in**.

**Every time after that:** email and password, then **Enter your code** with the newest 6-digit code from the app.

Good to know:

- You have 10 minutes between the password and the code. After 5 wrong codes you start again.
- Too many wrong passwords locks sign-in for 15 minutes. Wait and try again.
- If codes keep failing, set your phone's time to automatic.
- You stay signed in for 8 hours of activity. Click **Sign out** (top right) on shared computers.
- **New to SRCA?** Click **Request access** on the sign-in page. An Admin must approve you before you can sign in.
- **Lost or new phone?** Ask an Admin to use **Reset sign-in codes** (section 10). You set up the app again at your next sign-in.
- **Change your password:** click your name (top right), then **Change password**.

## 2. Roles: who can do what

| Role | Can do |
|---|---|
| **Admin** | Everything, plus deleting records, **Export CSV**, the **Staff** page and the **Audit log** |
| **Editor** | Update inquiries (status, owner, notes, archive), review field entries, edit and publish content, withdraw consent, add and edit records under **Data** |
| **Viewer** | Look at everything except **Data**, change nothing |

Buttons your role can't use are hidden, and the server also refuses the action. Field app access is a separate tick box an Admin sets per person.

## 3. The dashboard

The **Dashboard** is the first page after signing in.

- Four coloured tiles: **Total inquiries**, **New inquiries**, **Active partners & donors** and **Field entries to review**. Click a tile to open that list.
- **Needs a reply** (the overdue metric): the number of inquiries that have had **no staff response for more than 5 business days** (weekends don't count). Spam is left out. The list shows each name and how many days it has waited. An inquiry leaves this list as soon as someone moves its status on from New or ticks "I've replied" (section 4). When it is empty you'll see "Every new inquiry has had a reply. Nice work."
- **Recent inquiries** and **Quick actions** (**Reply to new inquiries**, **Review field entries**, **Edit website content**, and for Admins **Export CRM (CSV)**).

The owner of an overdue inquiry also gets one reminder email (Admins get it if nobody owns it).

## 4. Working an inquiry

**Inquiries** lists everything sent through the website's Get Involved form. Use **Search**, **Status**, **Type**, **Pillar** and **Owner**, then **Apply** (**Clear** resets). The **Current** and **Archived** tabs keep old inquiries out of the way without deleting them.

Click a name to open it. The left side shows the contact and their answers, plus **Other inquiries from this contact** if the same email has written before. Under **Manage** (Editors and Admins):

1. **Status:** New, Contacted, In conversation, Partner/Donor or Closed. Every change is kept in **Status history**.
2. **Staff owner:** who is responsible. The new owner gets an email with a link.
3. **Add a note:** what happened (for example "Called Tuesday, sending annual report"). Notes are kept with your name and date.
4. Tick **I've replied to this person** if you replied but don't want to change the status yet. This stops the 5-day reminder.
5. Tick **This is spam** to hide junk from the normal lists (it is kept, not deleted).
6. Click **Save changes**.

**Archive inquiry** moves a finished inquiry to the Archived tab. **Restore inquiry** brings it back.

## 5. Exporting the CRM (Admins)

On **Inquiries**, click **Export CSV** (or **Export CRM (CSV)** on the dashboard). You get `srca-inquiries.csv` with every inquiry, including spam and archived ones, which opens in Excel or Google Sheets.

- Every export is written to the audit log with your name and the number of rows.
- The file contains personal information. Keep it in SRCA's own Google Drive, never on a USB stick or personal email, and delete local copies when done.

## 6. Reviewing field entries

Field workers' entries from the phone app arrive in **Field entries** under the **Pending** tab. Only approved entries count toward public results and appear on the Impact Map.

1. Click an entry's date to open it. Check the numbers, note, place and photo.
2. Check **Photo consent**: every person in a photo needs a ✓. A child needs a guardian's name. "✗ No consent recorded" means the photo can't be published.
3. Click **Approve**, or type a **Reason, if rejecting** (kept with the entry; tell the field worker yourself) and click **Reject**.

If someone else reviewed it first, you'll see "That entry was already reviewed by someone else."

**Conflicts:** an entry marked **Conflict** was changed on the phone after the office changed it. The box **Two versions of this entry** shows both. Click **Keep this version** (the office copy) or **Keep phone version**. Nothing is lost until you choose.

## 7. Publishing page text and stories

Open **Content**. It has four tabs: **Pages**, **Stories**, **Projects** and **Businesses**. Click **Edit** next to an item.

**Page text (Pages tab):**

1. Change the **Text** (leave a blank line for a new paragraph).
2. **Save draft** keeps it private. **Publish** makes it live straight away.
3. **Version history** lists every version with who saved it and when. The live one is marked **Live**.
   - **Publish version N** puts an older draft live.
   - **Copy into a new draft** copies an old version so you can republish it or edit it first (nothing is overwritten).

**Stories (Stories tab):**

1. Click **+ New story**, fill in **Title**, **About** (the project or business) and **Story**, and click **Save draft**. New stories always start as drafts.
2. Under **Consent (one row per person in the story)**, open **Record someone's consent**, enter their **First name** and **Last name**, **How** and **Date given** (for a child, tick **This person is a child (under 18)** and add the guardian's name), and click **Save consent**.
3. Optionally **Add a photo from an approved field entry** and click **Add photo**.
4. Set **Status** to **Published** and click **Save story**. The story appears on the Our Work page. A story with no consent can't be published.
5. To take a story down, set **Status** to **Withdrawn** and click **Save story**.

## 8. Withdrawing consent

If someone (or their guardian) changes their mind, act the same day.

- **Story:** Content → Stories → the story → **Withdraw** next to the person's name. The story comes off the public site and can't be published again.
- **Photo:** Field entries → the entry → **Photo consent** → **Withdraw** next to the person, or from the photo list inside a story. The photo leaves the public site at once.

The record is kept with who withdrew it and when, so SRCA can show it acted. The photo's direct link stops working for the public at the same moment.

## 9. Ending a project or business

Content → **Projects** or **Businesses** → **Edit**:

- **End now and hide from site** sets the end date to today. It disappears from the public site and the field app's list, but its history and figures are kept.
- **Restore to public site** undoes it.
- **+ New project** / **+ New business** adds one; **Save** saves edits.

## 10. Managing staff (Admins)

All on the **Staff** page; no developer needed.

- **New people** click **Request access** on the sign-in page. The account stays switched off until an Admin approves it under **Waiting for approval** (the Staff tab shows how many are waiting): pick the role and click **Approve**, or **Decline**.
- **Add someone directly:** **Add a staff member**, with a temporary password given in person, then **Add staff member**.
- **Change a role, name, email, field app access or public contact listing:** **Manage** next to the person, then **Save changes**. Role changes apply on their next click. You can't change your own role or remove yourself, and there is always at least one active Admin. **What can each role do?** on the Staff page summarises the roles.
- **Forgotten password:** Manage → **Forgotten password** → **New temporary password** → **Set password**. Anyone can change their own password by clicking their name (top right).
- **Lost phone:** Manage → **Reset sign-in codes**.
- **Remove:** Manage → **Remove access**. They are signed out at once and their open inquiries become Unassigned. People with history (notes, reviews, sign-ins) are kept but switched off so records still say who did what, and can be brought back with **Restore** under **Removed accounts**; everyone else is deleted.
- Every one of these actions is written to the audit log.

## 11. Audit log (Admins)

**Audit log** shows who signed in, created, updated, approved, rejected, published, deleted or exported what, and when, newest first. Filter by **Action**, **Staff member** and **Record type**, then **Apply**. Use **Older** and **Newer** to page. Nobody can edit or delete entries.

Suggested habit: once a week, filter by **Export** and **Login** and check nothing looks unusual.

## 12. Data and university applications (Admins and Editors)

**Data** lists every table in the database. Choose one to search, add or edit its records. Admins can also delete a record if nothing else uses it.

- Lists the website depends on have locked names. History, photo and consent records are view only.
- Projects, inquiries, stories and other records with their own screens link to those screens.
- Documents, spending and board members can be managed here, but the public About page doesn't show them yet.

**University applications:** teams apply from **Get Involved → University → Browse university projects → Apply**. The Dashboard shows how many are new.

1. Open **Data → Applications** and choose the application.
2. Under **Application scores**, choose **Add** to score it against the rubric.
3. Change **Application status** and choose **Save changes**. The team isn't emailed automatically, so contact the team lead yourself.
4. For an approved team, add each payment under **Milestones and funding**.

## 13. Sign-off test

Do these three tasks with SRCA staff watching (or doing them). Tick each when it works.

| # | Task | Steps | Expected result | Done by | Date | OK? |
|---|---|---|---|---|---|---|
| 1 | Publish an update | Content → Pages → **Edit** any section → change a sentence → **Publish** → open the public page | The change shows on the public site; Version history shows it as **Live** with your name | ____________ | ________ | ☐ |
| 2 | Approve a field entry | Record an entry in the field app (or use a pending one) → Field entries → **Pending** → open it → check consent → **Approve** | It moves to **Approved**; the public results and Impact Map include it; the audit log shows "Approve" | ____________ | ________ | ☐ |
| 3 | Export the CRM | Sign in as an Admin → Inquiries → **Export CSV** → open the file | Every inquiry is in the file; the audit log shows "Export" with the row count | ____________ | ________ | ☐ |

Signed off for SRCA: ______________________ (name) ______________ (date)

Signed off for the team: ______________________ (name) ______________ (date)
