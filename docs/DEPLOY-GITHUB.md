# Deploying from GitHub to the VPS

For crm-massnepal.krimustech.com. The general server steps (PostgreSQL, pm2, https, backups) are in SERVER-SETUP.md. This page covers the GitHub part and the daily update flow.

## One time setup

1. Point the subdomain: add an A record for `crm-massnepal` at krimustech.com to the VPS address.
2. On GitHub, open the repository, then Settings, Deploy keys, Add deploy key. Paste the VPS public key. Tick **Allow write access** only if you want the VPS to push changes back. For a pull-only server leave it off.
3. On the VPS, clone with the SSH address (git@github.com:...), not the https one.
4. Create `backend/.env` on the VPS by hand from `backend/.env.example`. It is never in GitHub. Set a new encryption key, new JWT secrets, `NODE_ENV=production`, `SERVE_FRONTEND=true`, `TRUST_PROXY=1`, and `CLIENT_ORIGIN=https://crm-massnepal.krimustech.com`.
5. Follow SERVER-SETUP.md sections 2 to 5: install, build the screens, `npx prisma migrate deploy`, `npm run seed`, start with pm2, put the web server in front with https for the subdomain.

Keep a safe copy of the encryption key. Without it the saved email and provider secrets cannot be read.

## Updating the server after a change

```bash
cd /path/to/mass-nepal
git pull
cd backend && npm install && npx prisma migrate deploy
cd ../frontend && npm install && npm run build
pm2 restart mass-crm
```

## Keeping GitHub and the VPS in step

- Make changes in one place, commit, push, then pull on the other. Never leave edits uncommitted on the VPS.
- If changes are made on the VPS, commit and push them from there (needs the write deploy key), preferably to a branch such as `vps-changes`, then merge on GitHub and pull on your computer.
- Before you start work on your computer, run `git pull`.

## Never in GitHub

`backend/.env`, `backend/uploads`, `backups`, `node_modules`, log files. These are listed in `.gitignore`. Uploads and backups live only on the VPS, so include them in your server backups.
