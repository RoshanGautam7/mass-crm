# Mass Group CRM

Data entry and tracking for China to Nepal container shipments. Read PLAN.md for the plan. To put it on a real server, follow docs/SERVER-SETUP.md.

## Folders

- `backend/` Node, Express, Prisma, PostgreSQL. API on port 4000.
- `frontend/` React, Vite, Tailwind. Screens on port 5173.
- `uploads` (inside `backend/`) holds uploaded documents. It is never served as web files.

## Run it on a development machine

1. Create a PostgreSQL database named `mass_crm`.
2. Copy `backend/.env.example` to `backend/.env` and fill it in. Make the encryption key with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
3. In `backend/`: `npm install`, `npx prisma migrate deploy`, `npm run seed`, then `npm start`.
4. In `frontend/`: `npm install`, then `npm run dev`.
5. Open http://localhost:5173 and log in with the seed admin from `backend/.env`.

## Useful commands (in `backend/`)

| Command | What it does |
| --- | --- |
| `npm test` | Runs every automatic check (470 at the moment). |
| `npm run seed` | Adds the starting roles, permissions, ports, shipment types and document types. Safe to run again. |
| `npm run demo` | Adds sample shipments, parties and liners for trying things out. |
| `npm run demo:clear` | Removes the sample data. Run this before real use. |
| `npm run backup` | Takes a backup now (database dump plus a copy of uploaded files). The app also does this every night. |
| `npm run backup:test` | The restore test. Loads the newest backup into a throwaway database and checks it. |
| `npm run restore -- <dump file> --yes` | Puts a backup back. Replaces the live database. Stop the app first. |

## Where things live

- Permissions are rows in the database. The owner edits them in the app.
- Money is hidden on the server in `backend/src/lib/money.js`, for every response.
- Bill and profit are worked out in `backend/src/lib/jobBill.js`. Nothing is stored.
- The 14 day billing countdown settings are in `backend/src/lib/billingWindow.js`.
- Brand colours are Tailwind tokens at the top of `frontend/src/index.css`.
- The logo is one file, `frontend/src/assets/logo.jpg`, used only by `frontend/src/components/Logo.jsx`.
