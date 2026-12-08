# TripSplit

**Plan the road. Split the bill.**

🌐 **Live App:** https://tripsplit-9tj6.onrender.com

Collaborative group trip planner with multi-stop routes and expense settlement.

## Features
- Trips with invite link or join code, admin and member roles, late join and early leave
- Shared route: add, insert, edit, reorder and remove stops, travel mode per leg
- Equal or exact splits, fixed costs, live balances
- Summary with category and day charts, paid vs consumed, settlement plan

## Extra features
- Fewest-payments settlement (exact search up to 16 people with non-zero balances)
- One-tap demo trip
- Google Maps link for each leg (no API key)
- CSV export and WhatsApp sharing
- Auto sync every 4 seconds

## Tech stack
Node.js HTTP server, PostgreSQL (`pg`), plain HTML/CSS/JS, Overpass font.

## Setup
Local, no database needed: `node server.js`, then open http://localhost:3000.
With Postgres: `npm install`, copy `.env.example` to `.env`, set `DATABASE_URL`, run `node --env-file=.env server.js`.

## Environment variables
`DATABASE_URL` (Postgres connection string), `PORT`.

## Deploy (Render + Neon)
1. Push this folder to GitHub.
2. Create a free Postgres database on Neon and copy its connection string.
3. On Render, create a Web Service from the repo. Build: `npm install`. Start: `npm start`.
4. Add `DATABASE_URL` in the environment settings. The server refuses to start on Render without it. Check that `/api/health` shows `postgres`.

## Tests
`node test.js https://your-app-url` (default http://localhost:3000) checks simultaneous edits and date validation. It creates a test trip.

Expense dates, including fixed costs, must fall within the trip dates.

## Verification

- Automated tests: 9/9 passed locally using JSON file storage.
- PostgreSQL connection verified locally and on Render.
- Live trip creation and refresh persistence tested.
- Invite-code joining tested using a separate Incognito session.
- Route and expense updates synced between two users.
- Mobile layout manually tested at 400px width.

Note: The automated test suite does not cover every expense-splitting,
late-joiner, early-leaver or settlement scenario.

## Late-joiner logic
Each member has a "charged from" and "left on" date (day level, IST). By default an expense includes only people whose range covers its date. Only the admin can include others. Changing a date removes that person from affected equal, non-fixed splits and re-splits them; exact splits must be edited first. Fixed costs keep their listed people.

## Money and settlement logic
Amounts are integer paise. Equal splits give leftover paise one each, so shares always sum to the total. Net = paid − consumed. People are divided into the most zero-sum groups possible, then each group is matched debtor to creditor, which also cancels circular debts. All of this is deterministic code.

## Concurrency
The server applies individual actions under a database row lock, so edits to different items are never lost. Two edits to the same item: the later one wins.

## Limitations
Identity is a token in the browser (no accounts or recovery). Use a private window to test a second user.

## Screenshots

### Route
![Route](screenshots/route.png)

### Expenses
![Expenses](screenshots/expenses.png)

### Balances
![Balances](screenshots/balances.png)

### People
![People](screenshots/people.png)

### Summary
![Summary](screenshots/summary.png)
