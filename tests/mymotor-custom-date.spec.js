import { test } from '@playwright/test';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

test.use({
    storageState: 'playwright/.auth/mymotor-user.json'
});

// ============================================================
// COLLECT MY MOTOR SESSION IDS FOR START_DATE .. END_DATE (.env)
//
// Uses the same date-range API the My Motor support screen uses:
//   GET /ops/v1/sessions?page=N&limit=100&from_date=<UTC>&to_date=<UTC>
// Dates in .env are IST calendar days (YYYY-MM-DD), both inclusive:
//   START_DATE 00:00 IST  ->  END_DATE 23:59:59 IST
// ============================================================

const START_DATE = process.env.START_DATE;
const END_DATE = process.env.END_DATE;

const API_BASE = 'https://prod-ev-roaming-hub.mymotor.one/ops/v1/sessions';
const PAGE_LIMIT = 100; // API max per page

const JSON_OUTPUT_FILE = 'test-data/mymotor-session-ids-custom.json';
const CSV_OUTPUT_FILE = 'test-data/mymotor-session-ids-custom.csv';

// ============================================================
// VALIDATE ENV DATES
// ============================================================

function validateDate(name, value) {
    if (!value) {
        throw new Error('START_DATE and END_DATE must be added to .env');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error(`Invalid ${name}: ${value}. Use YYYY-MM-DD`);
    }
    const d = new Date(`${value}T00:00:00+05:30`);
    if (isNaN(d) || d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) !== value) {
        throw new Error(`Invalid calendar date for ${name}: ${value}`);
    }
}

validateDate('START_DATE', START_DATE);
validateDate('END_DATE', END_DATE);

if (START_DATE > END_DATE) {
    throw new Error(`START_DATE (${START_DATE}) cannot be after END_DATE (${END_DATE})`);
}

// IST day boundaries -> UTC instants for the API
const FROM_UTC = new Date(`${START_DATE}T00:00:00+05:30`);
const TO_UTC = new Date(new Date(`${END_DATE}T00:00:00+05:30`).getTime() + 24 * 3600 * 1000);

const toApiTime = d => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const istDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// ============================================================
// MAIN TEST
// ============================================================

test('Collect Custom Date My Motor Session IDs', async ({ page }) => {

    console.log('==========================================');
    console.log('MY MOTOR CUSTOM DATE SESSION COLLECTION');
    console.log('==========================================');
    console.log(`Start Date: ${START_DATE} (IST)`);
    console.log(`End Date  : ${END_DATE} (IST)`);
    console.log(`API range : ${toApiTime(FROM_UTC)} -> ${toApiTime(TO_UTC)} (UTC)`);
    console.log('');

    // --------------------------------------------------------
    // Open My Motor with the saved login and take the auth
    // headers from the app's own API call (no secrets in code).
    // --------------------------------------------------------

    const authHeadersPromise = page.waitForRequest(
        r => r.url().startsWith(API_BASE),
        { timeout: 60000 }
    );

    await page.goto('https://support-ev.mymotor.one/', { waitUntil: 'domcontentloaded' });

    let appRequest;
    try {
        appRequest = await authHeadersPromise;
    } catch {
        throw new Error(
            'My Motor did not load sessions -- login may have expired. ' +
            'Run: npx playwright test tests/mymotor-auth.setup.spec.js --headed'
        );
    }

    const appHeaders = appRequest.headers();
    const authHeaders = {
        accept: 'application/json',
        ...(appHeaders.authorization && { authorization: appHeaders.authorization }),
        ...(appHeaders['x-access-key'] && { 'x-access-key': appHeaders['x-access-key'] })
    };

    console.log('My Motor login OK');
    console.log('');

    // --------------------------------------------------------
    // Page through the API for the date range
    // --------------------------------------------------------

    const sessionIds = new Set();
    const perDay = {};
    let skippedOutOfRange = 0;
    let totalPages = 1;
    let totalCount = null;

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {

        const url =
            `${API_BASE}?page=${pageNumber}&limit=${PAGE_LIMIT}` +
            `&from_date=${encodeURIComponent(toApiTime(FROM_UTC))}` +
            `&to_date=${encodeURIComponent(toApiTime(TO_UTC))}`;

        let body;
        for (let attempt = 1; attempt <= 3; attempt++) {
            const res = await page.request.get(url, { headers: authHeaders });
            if (res.ok()) {
                body = await res.json();
                break;
            }
            console.log(`Page ${pageNumber}: HTTP ${res.status()} (attempt ${attempt}/3)`);
            if (res.status() === 401 || res.status() === 403) {
                throw new Error(
                    `My Motor API returned ${res.status()} -- login expired. ` +
                    'Run: npx playwright test tests/mymotor-auth.setup.spec.js --headed'
                );
            }
            if (attempt === 3) {
                throw new Error(`Failed to fetch page ${pageNumber}: HTTP ${res.status()}`);
            }
            await page.waitForTimeout(2000 * attempt);
        }

        const rows = body.data || [];
        if (body.metadata) {
            totalPages = body.metadata.total_pages || totalPages;
            totalCount = body.metadata.total_count ?? totalCount;
        }

        for (const s of rows) {
            if (!s.session_pid) continue;

            // Safety check: keep only sessions whose start time is inside the IST range
            const day = s.start_time ? istDay(s.start_time) : null;
            if (!day || day < START_DATE || day > END_DATE) {
                skippedOutOfRange++;
                continue;
            }

            sessionIds.add(s.session_pid);
            perDay[day] = (perDay[day] || 0) + 1;
        }

        console.log(`Page ${pageNumber}/${totalPages}: ${rows.length} rows, collected so far ${sessionIds.size}`);
    }

    // --------------------------------------------------------
    // Save outputs (same format as before)
    // --------------------------------------------------------

    const sessionIdList = [...sessionIds];

    fs.mkdirSync('test-data', { recursive: true });

    fs.writeFileSync(
        JSON_OUTPUT_FILE,
        JSON.stringify({
            date_from: START_DATE,
            date_to: END_DATE,
            collected_at: new Date().toISOString(),
            total_sessions: sessionIdList.length,
            session_ids: sessionIdList
        }, null, 2)
    );

    fs.writeFileSync(
        CSV_OUTPUT_FILE,
        ['session_id', ...sessionIdList.map(id => `"${String(id).replace(/"/g, '""')}"`)].join('\n')
    );

    // --------------------------------------------------------
    // Summary
    // --------------------------------------------------------

    console.log('');
    console.log('==========================================');
    console.log('COLLECTION COMPLETE');
    console.log('==========================================');
    console.log(`Date Range: ${START_DATE} → ${END_DATE}`);
    console.log(`Sessions collected : ${sessionIdList.length}`);
    if (totalCount !== null) console.log(`API total_count    : ${totalCount}`);
    if (skippedOutOfRange) console.log(`Skipped (outside range): ${skippedOutOfRange}`);
    console.log('Per day (IST):');
    Object.keys(perDay).sort().forEach(d => console.log(`  ${d}: ${perDay[d]}`));
    console.log(`JSON created: ${JSON_OUTPUT_FILE}`);
    console.log(`CSV created : ${CSV_OUTPUT_FILE}`);

    if (totalCount !== null && sessionIdList.length !== totalCount) {
        console.log(
            `⚠️ Collected ${sessionIdList.length} but API reported ${totalCount} -- ` +
            'check for duplicates or sessions outside the range.'
        );
    }
});
