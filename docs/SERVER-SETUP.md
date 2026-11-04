# Server setup notes

How to put Mass Group CRM on the client's own server, keep it backed up, and bring it back if something goes wrong. The server type is not decided yet, so Linux and Windows steps are both here. Everything stays on the client's server. Nothing goes to the cloud.

## 1. What the server needs

- Node.js 22 or newer (built and tested on 24).
- PostgreSQL 15 or newer (built and tested on 17).
- A web server in front for https. Caddy is the easiest. nginx or IIS also work.
- A second disk, or another machine, for backups.
- Internet access only for sending email, SMS and WhatsApp.

The app is small. A modest office server or a small virtual machine is plenty.

## 2. First install

1. Put the project folder on the server, for example `/srv/mass-crm` or `C:\mass-crm`.
2. Create the database and a database user:

   ```bash
   psql -U postgres -c "CREATE USER masscrm WITH PASSWORD 'pick-a-long-password';"
   psql -U postgres -c "CREATE DATABASE mass_crm OWNER masscrm;"
   ```

3. Copy `backend/.env.example` to `backend/.env` and fill it in:

   | Setting | What to put |
   | --- | --- |
   | `DATABASE_URL` | `postgresql://masscrm:the-password@localhost:5432/mass_crm?schema=public` |
   | `NODE_ENV` | `production` |
   | `PORT` | `4000` (the web server forwards to this) |
   | `SERVE_FRONTEND` | `true` (the app serves its own screens, so there is only one program to run) |
   | `TRUST_PROXY` | `1` (the web server provides https) |
   | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | two different random strings of at least 32 characters |
   | `SETTINGS_ENCRYPTION_KEY` | 64 random hex characters |
   | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | the first super admin. The password must be at least 12 characters |
   | `UPLOAD_DIR` | where uploaded documents live, outside any web folder, for example `/srv/mass-crm-data/uploads` |
   | `PG_BIN_DIR` | the PostgreSQL `bin` folder, for backups. Leave empty on Linux if `pg_dump` is on the path. Windows: `C:/Program Files/PostgreSQL/17/bin` |

   Make a random secret with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

   The app refuses to start on a real server (`NODE_ENV=production`) if the login secrets are short or still say `change-me`, and the seed refuses the example admin password.

4. **Keep a copy of the `.env` file somewhere safe and off the server.** The `SETTINGS_ENCRYPTION_KEY` in it is the only way to read the saved email password and provider keys. Backups do not contain the `.env` file. Lose the key and those settings must be typed in again.

5. Install, set up the database, and build the screens:

   ```bash
   cd backend
   npm ci --omit=dev
   npx prisma migrate deploy
   npm run seed
   cd ../frontend
   npm ci
   npm run build
   ```

6. Start the app and check it: `cd backend && npm start`, then open `http://localhost:4000/api/health`. It should answer `{"ok":true}`.

## 3. Keep it running

The app has to start by itself after a reboot and restart if it stops.

**PM2 (works on Linux and Windows):**

```bash
npm install -g pm2
cd backend
pm2 start src/server.js --name mass-crm
pm2 save
pm2 startup
```

Follow the one line `pm2 startup` prints. On Windows use `pm2-windows-startup`, or run it as a Windows service with NSSM:
`nssm install MassCRM "C:\Program Files\nodejs\node.exe" src\server.js` and set the start folder to the `backend` folder.

Check on it with `pm2 status` and `pm2 logs mass-crm`.

## 4. Https

Https is required. Users type passwords into this app.

**Caddy** (with a real domain name, it gets and renews the certificate by itself):

```
crm.example.com {
    reverse_proxy localhost:4000
}
```

If the CRM is only used inside the office with no public domain, the certificate has to come from somewhere else: the company's own certificate authority, or Caddy's internal one (`tls internal`) with its root certificate installed on each computer. A self signed certificate that people click past is not good enough, it teaches them to ignore warnings.

If you use nginx, raise the upload limit to match the app: `client_max_body_size 20m;`.

## 5. Firewall and database

- Open only ports 80 and 443 to the office. Do not open 4000 or 5432.
- Keep PostgreSQL listening on `localhost` only (`listen_addresses = 'localhost'`).
- Run the app as a normal user, not as root or Administrator.
- Only the app's user should be able to read the `.env` file and the uploads folder.

## 6. Before the client uses it

- [ ] Run `npm run demo:clear` in `backend/` to remove sample data. Skip `npm run demo` on the real server.
- [ ] Log in as the super admin and choose **Change password** at the top right, so the password from the `.env` file is no longer in use. Then add the owners and staff in **Users and access**, and ask each person to change the password you gave them the first time they log in. An admin can still reset a forgotten password in **Users and access**.
- [ ] **Settings**: enter the email server details, the reminder recipients (emails, or a role name to reach everyone with that role) and the daily send time. Use **Send test message**, then **Send reminders now**.
- [ ] **Settings, Backups**: set the backup folder to a path on a different disk (see section 7).
- [ ] **Document setup**: fill in the real document types and tick the required ones for each shipment type once the client has said what TT, DAP and LC need.
- [ ] **Master data**: add the real liners and parties with **Add many**.
- [ ] Ask for a transparent logo (PNG or SVG), then replace `frontend/src/assets/logo.jpg` and rebuild.
- [ ] Do the backup and restore test in section 7.

## 7. Backups

**What happens every night.** At the time set in Settings (default 02:00, Nepal time) the app:

1. Saves a copy of the whole database as `db/2026-11-03_0200.dump` and checks that the file can be read back. A dump that cannot be read is thrown away and counted as a failure.
2. Copies every uploaded document into `uploads/`. It only adds files. A document that someone deletes from the CRM stays in the backup, so a mistake can be undone.
3. Removes database dumps older than the days to keep (default 14), but always keeps the newest 3.
4. Writes `last-backup.json`, shows the result in **Settings, Backups**, and writes it to the audit log.

If a backup fails, the reminder recipients get an email saying so. Also look at **Settings, Backups** now and then. It shows when the last backup ran.

**Where.** Set the backup folder in Settings to a full path such as `D:\Backups` or `/mnt/backup/mass-crm`. A second disk protects against a failed disk. It does not protect against fire, theft or a ransomware attack on the whole server, so keep one more copy somewhere else, such as another machine in another building. Copy the backup folder there once a day with `robocopy` (Windows) or `rsync` (Linux).

**Without the app running.** `npm run backup` in `backend/` does the same job from the command line. Use it from cron or Windows Task Scheduler if you want backups even when the app is stopped.

**The restore test.** A backup nobody has ever restored is a hope, not a backup. Run this before go live and then once a month:

```bash
cd backend
npm run backup
npm run backup:test
```

It loads the newest backup into a throwaway database, prints how many users, shipments, documents, parties, liners and audit entries came back next to the live numbers, then deletes the throwaway database. It never touches the real database. Look for `RESTORE TEST PASSED`.

**Bringing a backup back (real restore).** This replaces the live database.

1. Stop the app (`pm2 stop mass-crm`).
2. See what it would do: `npm run restore -- D:\Backups\db\2026-11-03_0200.dump`
3. Do it: `npm run restore -- D:\Backups\db\2026-11-03_0200.dump --yes`
4. Start the app (`pm2 start mass-crm`) and open a few shipments and documents to check.

Uploaded files are copied back from the backup's `uploads` folder, only the ones that are missing, so nothing is overwritten.

**If the whole server is lost.** Install on a new server (sections 1 to 3, skip `npm run seed`), use the saved copy of the old `.env` file so the encryption key is the same, run `npx prisma migrate deploy`, then restore the newest backup as above.

## 8. Updating the app

1. Take a backup first: `npm run backup`.
2. Get the new version of the project folder.
3. `cd backend`, `npm ci --omit=dev`, `npx prisma migrate deploy`.
4. `cd ../frontend`, `npm ci`, `npm run build`.
5. `pm2 restart mass-crm`.

## 9. Still to decide with the client

- What the server is (Linux or Windows, office or hosted), and who looks after it.
- Who checks the backups, and where the off-site copy goes.
- Who owns the WhatsApp Business account and who pays the provider. WhatsApp is built and waiting for a key.
- The Sparrow SMS price for the expected volume.
- Which email address the app should send from.
