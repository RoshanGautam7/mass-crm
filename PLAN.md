# Mass Group CRM: Build Plan

Written 2026-11-01 for Roshan. It sets the working rules, including stopping at a checkpoint after every module.

## Overview

Version 1 is a data entry and tracking tool for Mass Group's China to Nepal container business, promised to the client for Friday 6 Nov 2026. It starts only after a customer confirms a deal, so there is no inquiry or negotiation tracking.

**Who uses it:** Roshan as super admin, the owners or managers, and department staff in billing, documents and reception.

**Included in version 1**

- Master data for liners, ports and parties, chosen with a type-ahead field that can also add a new entry on the spot
- One job record per confirmed deal, from booking to unloaded and complete
- Cost price, selling price and optional extra charges, with margin always calculated
- Document upload with a required-documents checklist per shipment type
- Reminders three days before every ETD and ETA, with a follow-up button
- Roles, departments and permissions the owner controls, plus temporary assignments
- A small set of basic reports

**Left out for now**

- Inquiry and quote tracking
- Actual (as opposed to estimated) dates
- AI data entry, planned for roughly a year later
- Recording storage penalties. The CRM exists to prevent them with countdowns and warnings.

## Job lifecycle

A job is created only after the customer confirms the deal, then moves through eight generic statuses. Three estimated dates drive it: ETD from the China port, ETA at the India port (Visakhapatnam, Kolkata or Haldia) and ETA at Birgunj.

1. **Confirmed:** job created with prices and route
2. **Departed:** documents are uploaded while the shipment is in transit
3. **At India port:** optional extra charges can be added
4. **At Birgunj:** the 14 day billing window starts
5. **Billed:** the final bill adds up every stage
6. **At factory:** the truck from Birgunj reaches the factory
7. **Unloaded:** marked once the goods are unloaded
8. **Complete:** vehicle number entered, job closed

Reminders start 3 days before the ETD, the ETA at the India port and the ETA at Birgunj.

The route, transport mode, border entry and customs choice are all known when the job is created, so nothing changes mid journey. Rail is the normal leg from the India port to Birgunj. Road is the exception and adds the truck charges.

## Tech stack and architecture

The stack is the one Roshan already knows well, and everything runs on the client's own server because they do not want files or data in the cloud.

| Layer | Choice | Note |
| --- | --- | --- |
| Frontend | React with Vite and Tailwind | Brand colours set once as Tailwind theme tokens |
| Backend | Node with Express | Permission checks happen here, never only in the screens |
| Database | PostgreSQL with Prisma | Every field is a typed column, which keeps later AI entry easy |
| Login | JWT with refresh | Roles and permissions loaded from the database |
| Scheduler | node-cron | Send time read from settings and rescheduled live on save |
| Email | Nodemailer | SMTP details come from encrypted settings, not the env file |
| Files | Folder on the client's server | Outside the web root, served only through permission-checked endpoints |

**Reusable layers.** Anything repeated is built once and reused:

- **Notification layer:** one send function with swappable providers for email, WhatsApp and Sparrow SMS. Changing a provider means changing settings and keys, not code.
- **Toast layer:** the frontend passes a type and a message and the layer does the rest.
- **Shared building blocks:** one type-ahead field for liners, ports and parties (suggestions appear as you type, with an Add new option when nothing matches), one data table, one file uploader, one permission guard, one money field that formats and hides itself by permission.
- **Audit layer:** every create, update and status change writes to the audit log from one place.

## Branding

The CRM wears the Mass Group logo's two colours, a deep crimson red and a sky blue, on a clean white and grey base. The hex values below are estimates read from the logo image and should be checked against the original file.

| Role | Colour | Hex (estimate) | Used for |
| --- | --- | --- | --- |
| Primary | Crimson red | #B5252F | Primary buttons, active menu item, key headings |
| Secondary | Sky blue | #2B9BD4 | Links, info badges, charts, focus rings |
| Background | White | #FFFFFF | Page and cards |
| Surface | Light grey | #F4F6F8 | Sidebar, table stripes |
| Text | Dark slate | #1F2933 | Body text |
| Success | Green | #2E9E5B | Complete, followed up |
| Warning | Amber | #E0A100 | Billing window running low |
| Danger | Bright red | #D92D20 | Overdue, errors |

Danger red and the brand crimson must look different, so errors use a brighter red and always carry an icon and a label.

**Where the logo goes:** the login screen, the top of the sidebar, and the header of the final bill.

**Logo file:** the current image has a blurry background and a white box. For Friday it works on white screens only. Ask the client for a transparent PNG or an SVG, then swap it in one place.

## Data model

The model has three groups: master data, the job itself, and the supporting tables for people, permissions and reminders. Money fields live in their own columns so they can be hidden at the API.

| Table | Key fields |
| --- | --- |
| liners | name, contact, active |
| ports | name, country, type (China departure, India arrival, Nepal border) |
| parties | name, contact person, phone, email, factory address |
| shipment_types | name (for example TT, DAP, LC), active |
| document_types | name, active |
| shipment_type_documents | shipment type, document type, required |
| jobs | bill number, party, liner, shipment type, container size, quantity, departure port, India arrival port (Visakhapatnam, Kolkata or Haldia), border entry (Birgunj or Nepalgunj), transport mode (rail or road), ETD, ETA India, ETA Birgunj, status, vehicle number, billing done date, created by, created at |
| job_money | job, cost price, selling price, road cost, road selling price, customs handled by us (yes or no), customs cost, customs management fee |
| job_extra_charges | job, stage (India port or Birgunj), label, our cost, selling price |
| job_documents | job, document type, file path, uploaded by, uploaded at |
| reminders | job, which date (ETD, ETA India, ETA Birgunj), due date, followed up, followed up by, followed up at, last sent |
| users | name, email, password hash, department, role, active |
| departments and roles | name, description |
| permissions and role_permissions | permission key, which role has it |
| temp_assignments | user, permissions granted, start date, end date |
| settings | key, value, encrypted flag (SMTP, recipients, reminder time, provider keys) |
| audit_log | who, what, which record, before and after, created at |

Margin and profit are never stored. They are calculated from cost and selling price every time, so they can never disagree with the numbers.

## Money logic

The final bill is the base selling price plus every optional charge added along the way. Profit is the sum of the margin on each part. The first selling price is not final, because costs and profit are added at later stages.

| Part | When it applies | Cost to us | Billed to customer |
| --- | --- | --- | --- |
| Base shipment | Always | Liner cost price | Agreed selling price (typed in freely, not a fixed percentage) |
| Road leg | Only if transport mode is road | Flat truck amount | Flat amount plus our profit |
| Customs | Only if we handle customs | Customs amount | Customs amount plus a small management fee |
| Extra charges | Optional, at the India port and Birgunj stages | Typed per line | Typed per line |

Rail needs no extra calculation. Customs and road are switched on or off per job, and all of it is known when the job is created.

```
Final bill = S_base + S_road + (C_customs + F_mgmt) + sum(S_extra)
Profit     = Final bill - (C_base + C_road + C_customs + sum(C_extra))
```

In these formulas S is a selling amount, C is our cost, and F is the customs management fee. Margin on any line is selling minus cost, shown as an amount and a percentage.

**Rules**

- Margin fields are read only and always calculated.
- The road leg uses a flat amount for now, because there is not enough data for per distance pricing.
- Every money field is hidden by the server unless the user has the money permission.

## Roles and permissions

Permissions are data, not code. Owners and the super admin create departments, roles and permissions in the app, so new roles never need a developer.

| Role | Sees money fields | Typical abilities |
| --- | --- | --- |
| Super admin (Roshan) | Yes | Everything, including settings and encryption keys |
| Owner or manager | Yes | Create jobs, manage users, roles, departments, settings, reports |
| Billing | Only if the owner grants selling price | Prepare the final bill within the 14 day window |
| Documents | No | Track shipments, see party names, upload shipment and customs documents |
| Reception | No | Track shipments, see party names, mark reminders as followed up |

The defaults above are starting values. Everything except the super admin's access can be changed by the owner.

**Hiding money.** Cost, selling price, extra charges and profit are removed from the API response for anyone without the money permission. Hiding them only in the screens is not enough, because they would still show in the browser's network tab.

**Temporary assignments.** The owner can give one specific person extra access for a time window, for example to upload and review documents for one or two days.

- The assignment has a start date and an end date, and access ends automatically.
- The start date is also a visibility cutoff. The person sees only shipments, documents and audit entries created on or after it.
- The cutoff uses the created date, never the edited date, so an old job stays hidden even if someone updates it later.
- A far future end date such as 2099 works as a permanent assignment that still hides older history.

## Documents

After departure, the documents team uploads the papers for each job so they can be shown if the Indian port asks. Customs documents are uploaded the same way.

- Version 1 ships with four or five document types, which Roshan has already chosen. The full list of 10 to 15 comes later, and the client should confirm which ones matter most.
- Document types and shipment types are editable lists in settings, so adding one is a form entry, not a code change.
- Each shipment type (the client mentioned TT, DAP and LC) has its own required documents, ticked by the admin. The exact meaning of those terms is still to be confirmed with the client.
- When a job is created with a shipment type, the job page shows a checklist of its required documents and flags the missing ones.
- Files are stored on the client's server, outside the web root, and downloaded only through a permission-checked endpoint.
- Allowed types: PDF, JPG, PNG, with a size limit set in settings. Every upload and download is written to the audit log.

## Notifications and reminders

Reminders start three days before every ETD and every ETA, so a departure on 4 Nov starts alerting on 1 Nov. The goal is to act early, not to record problems afterwards.

**How a reminder runs**

1. A daily job, set by node-cron, runs at the time chosen in settings (for example 10 or 11 a.m.).
2. It finds every job date that falls within the next three days and is not yet marked as followed up.
3. It sends a message through the notification layer to the recipients set in settings, which can be individual emails or whole departments.
4. Reception or anyone with permission presses Followed up. That records who and when, and the reminders for that date stop.

**Channels**

| Channel | Status for Friday | Notes |
| --- | --- | --- |
| Email (SMTP) | Fully working | Server details entered by the owner in settings |
| WhatsApp | Built and ready for keys | Needs a WhatsApp Business API provider and approved message templates. Reminder messages count as utility messages, which are very cheap per message |
| Sparrow SMS | Built as a fallback | Prepaid credits, one credit per SMS. Price is by volume and needs a quote from Sparrow |

**Billing countdown.** Once a job lands at Birgunj, a 14 day billing window starts. The job list shows days left and turns amber, then red, as the deadline nears, so storage charges are avoided instead of recorded.

**Changing the send time.** Saving a new time in settings reschedules the job immediately. No restart is needed.

## Settings

Owners and the super admin manage everything below from one settings screen. Nothing here comes from the env file except the encryption key.

| Setting | Who can change it |
| --- | --- |
| SMTP host, port, email and password | Owner or super admin |
| Reminder recipients (emails or departments) | Owner or super admin |
| Daily reminder send time | Owner or super admin |
| WhatsApp and SMS provider and keys | Owner or super admin |
| Shipment types and their required documents | Owner or super admin |
| Document types | Owner or super admin |
| Departments, roles, permissions, temporary assignments | Owner or super admin |
| Upload size limit and allowed file types | Owner or super admin |

**Encrypted secrets.** The SMTP host, port, email and password, and any provider keys, are stored in the database encrypted with AES-256-GCM. The only secret kept outside the database is the encryption key, set once in the server environment. Stored secrets are never sent back to the screen. The form shows only that a value is set, with a way to replace it.

**Test buttons.** Each channel has a Send test message button, so the owner can confirm email, WhatsApp or SMS works before relying on it.

## Screens and reports

| Screen | What it does | Who sees it |
| --- | --- | --- |
| Login | Logo, email and password | Everyone |
| Dashboard | Jobs by status, upcoming ETD and ETA, billing countdowns, jobs needing follow up | Everyone, with money cards for owners only |
| Jobs list | Search and filter by party, liner, status, date. Status and days left shown as badges | Everyone, within their visibility |
| Create or edit job | Type to find a liner, port and party, or add a new one on the spot, then enter bill number, size, quantity, prices, dates and route | Owner, plus anyone granted it |
| Job detail | Timeline, dates, documents checklist, extra charges, final bill, audit trail, Followed up and status buttons | Based on permissions |
| Master data | Liners, ports, parties, for bulk adding and editing | Owner, super admin |
| Reminders | Upcoming reminders with a Followed up button | Reception, owner |
| Users and access | Users, departments, roles, permissions, temporary assignments | Owner, super admin |
| Settings | SMTP, recipients, send time, providers, shipment and document types | Owner, super admin |
| Reports | See below | Owner, super admin |

**Job statuses** are generic and ours to define: Confirmed, Departed, At India port, At Birgunj, Billed, At factory, Unloaded, Complete. Completing a job asks for the vehicle number.

**Basic reports for version 1**

- Total shipments and total profit for a chosen date range
- Profit per party
- Shipments per liner
- Jobs close to or past the 14 day billing deadline

The client did not ask for reports, so these are a small bonus for the demo. Anything bigger waits for their feedback.

## Security and backups

Because everything lives on the client's own server, safety and backups are our job, not a cloud provider's.

- **Passwords:** hashed with bcrypt or argon2, with a lockout after repeated failed logins.
- **Server side permissions:** every endpoint checks the user's role and any active temporary assignment. The screens are a convenience, not the protection.
- **Money fields:** removed from API responses for users without the money permission.
- **Visibility cutoff:** applied in the database query by created date for temporary assignments, including the audit log.
- **Secrets:** SMTP and provider credentials encrypted in the database, with the key only in the server environment.
- **Files:** stored outside the web root, with random file names, type and size checks, and permission checked downloads.
- **HTTPS:** required, with the app reachable only over HTTPS.
- **Audit log:** records who did what and when, with before and after values for changes.
- **Backups:** a nightly PostgreSQL dump plus a copy of the uploads folder, kept on a second disk or machine, with a restore test before go live. This matters more here because there is no cloud copy.

## Build order

The first version is due Friday 6 Nov 2026. Build by module, not by day. After each module, stop at a checkpoint so Roshan can test the endpoints and screens, then he decides whether to continue or stop for the day.

1. Foundation: project setup, Prisma schema, login, permission engine, encrypted settings, shared layers
2. Users and access: departments, roles, permissions, temporary assignments
3. Master data: liners, ports, parties
4. Jobs and money: job form, cost and selling price, road leg, customs, extra charges, statuses, final bill, job detail page
5. Documents: document types, shipment types, required documents, uploads, checklist
6. Reminders and notifications: daily job, follow up, billing countdown, email working, WhatsApp and SMS ready for keys
7. Reports and polish: basic reports, Mass Group branding, testing with sample jobs
8. Deploy: backups, deploy to the client's server, demo

## Later phases and open questions

**Later phases**

- Actual dates next to the estimates, so planned and real arrivals can be compared
- The full 10 to 15 document types and richer shipment type rules
- Distance based road pricing once there is enough data
- Around a year from now, AI entry: the client uploads liner details and about 90% of the form is filled automatically, with a person confirming. The typed columns in the data model are what makes this easy.
- Deeper reports and exports

**Open questions for the client**

- [ ] What do TT, DAP and LC mean for them, and which documents does each one need?
- [ ] Which four or five documents matter most for the demo?
- [ ] Which currencies are used? The liner cost may be in dollars while customs and trucking are in rupees, and the final bill may be in another currency. This decides whether we need currency fields and exchange rates.
- [ ] Since only estimated dates are stored, should the 14 day billing clock run from the estimated Birgunj arrival date?
- [ ] Who receives reminders: which emails and which departments?
- [ ] Can they send a transparent PNG or SVG of the Mass Group logo?
- [ ] Who owns the WhatsApp Business account, and who pays the provider fees?
- [ ] What server will it run on, and who looks after backups?

**Open items on our side**

- [ ] Confirm the exact brand hex values from the original logo file
- [ ] Get a price quote from Sparrow SMS for the expected volume
- [ ] Pick a WhatsApp provider and check the current Nepal utility message rate
