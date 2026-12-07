# MM Session Monitering

Playwright scripts that collect EV charging sessions from **My Motor**, **Pulse CMS** and the **OCPI Hub**, compare them, and produce reconciliation reports (cost mismatches, zero-energy sessions, missing sessions, SOC anomalies, pending sessions).

## Setup

1. Install Node.js 18 or newer.
2. Install dependencies and the browser:
   ```bash
   npm install
   npx playwright install chromium
   ```
3. Create your `.env`:
   ```bash
   cp .env.example .env
   ```
   Fill in the logins and the three API keys (`PULSE_ACCESS_TOKEN`, `OCPI_HUB_KEY`, `MYMOTOR_ACCESS_KEY`). Ask the team for the keys. Never commit `.env` or paste keys in chat.
4. Log in once. These open a browser, and you finish the login (OTP) there. The saved login goes to `playwright/.auth/`:
   ```bash
   npx playwright test tests/auth.setup.spec.js --headed          # Pulse CMS
   npx playwright test tests/mymotor-auth.setup.spec.js --headed  # My Motor
   ```
   Run them again whenever a login expires.

## Daily flow (yesterday's sessions)

Run in this order. Each step reads the files the previous step wrote.

| Step | Command | What it does |
|---|---|---|
| 1 | `npm run test:daily` | My Motor + Pulse: collect IDs, fetch details, SOC anomalies, reconciliation, Pulse pending and missing sessions |
| 2 | `npm run test:ocpi` | OCPI Hub: collect sessions, fetch details, compare with My Motor |
| 3 | `npm run report` | Combined summary report (My Motor + OCPI + Pulse); posts to Slack if `SLACK_WEBHOOK_URL` is set |

## Custom date flow

Set the dates in `.env`. They are IST calendar days, and both are included:
```
START_DATE=2026-12-01
END_DATE=2026-12-03
```
Then run:

| Step | Command |
|---|---|
| 1 | `npm run test:custom` |
| 2 | `npm run test:ocpi:custom` |
| 3 | `npm run report:custom` |

## Running one step at a time

The npm scripts chain the specs below. To rerun a single step:

**Daily, My Motor + Pulse**
```bash
npx playwright test tests/mymotor-auth.setup.spec.js --headed
npx playwright test tests/pulse-cms.spec.js --headed --timeout=800000
npx playwright test tests/mymotor-sessions.spec.js --headed --timeout=800000
npx playwright test tests/pulse-session-api.spec.js
npx playwright test tests/mymotor-session-api.spec.js --headed
npx playwright test tests/mymotor-soc-anomaly.spec.js
npx playwright test tests/session-monitoring.spec.js --headed
npx playwright test tests/pulse-pending-sessions.spec.js --timeout=800000
npx playwright test tests/pulse-missing-transactions.spec.js --headed --timeout=800000
```

**Custom date, My Motor + Pulse**
```bash
npx playwright test tests/mymotor-auth.setup.spec.js --headed
npx playwright test tests/pulse-custom-date.spec.js --headed --timeout=800000
npx playwright test tests/pulse-custom-session-api.spec.js --headed --timeout=800000
npx playwright test tests/mymotor-custom-date.spec.js --timeout=800000
npx playwright test tests/mymotor-custom-date-api.spec.js --timeout=800000
npx playwright test tests/mymotor-custom-date-soc-anomaly.spec.js
npx playwright test tests/session-monitoring-custom-date.spec.js --timeout=800000
npx playwright test tests/pulse-custom-pending-sessions.spec.js --timeout=800000
npx playwright test tests/pulse-missing-transactions.spec.js --headed --timeout=800000
```

**OCPI Hub**
```bash
# yesterday
npx playwright test tests/ocpi-sessions.spec.js --headed --timeout=800000
npx playwright test tests/ocpi-session-api.spec.js --timeout=800000
npx playwright test tests/ocpi-session-monitoring.spec.js
# custom date
npx playwright test tests/ocpi-custom-date.spec.js --headed --timeout=800000
npx playwright test tests/ocpi-custom-session-api.spec.js --timeout=800000
npx playwright test tests/ocpi-custom-date-monitoring.spec.js
```

## Rules used in the reports

- **Final cost mismatch** is flagged only when the difference is **more than ₹1** (My Motor vs Pulse, and My Motor vs OCPI).
- **Missing in My Motor (OCPI only)** counts a session only if the energy delivered is **more than 0.1 kWh**.
- **Pending reconciliation:** when Pulse already has the final energy but My Motor's recon hasn't run yet, the session is listed separately and not counted as a mismatch.

## Folders

| Folder | Contents |
|---|---|
| `tests/` | All specs. `tests/helpers/env.js` reads the API keys from `.env` |
| `test-data/` | Collected session IDs and details (written by the flows) |
| `reports/` | Output CSV reports |
| `playwright/.auth/` | Saved logins (private, never share) |

`test-data/`, `reports/`, `playwright/.auth/` and `.env` hold production data or credentials. They are git-ignored, so don't share them.

## Troubleshooting

- **"… is missing in .env"**: add that value to `.env` (see `.env.example`).
- **Login expired / 401**: run the auth setup spec for that system again (step 4 of Setup).
- **Custom-date API step says the file dates don't match `.env`**: run `tests/mymotor-custom-date.spec.js` first.
- **Browser missing**: run `npx playwright install chromium`.
