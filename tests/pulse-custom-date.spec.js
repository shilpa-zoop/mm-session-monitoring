const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
require('dotenv').config();


// ============================================================
// CONFIGURATION
// ============================================================

const START_DATE = process.env.START_DATE;
const END_DATE = process.env.END_DATE;

const PULSE_BILLS_URL =
    process.env.PULSE_BILLS_URL ||
    'https://console.pulseenergy.io/user/6kX34iF0f8j1PrCTOwJi#bills';


// ============================================================
// OUTPUT FILE
// ============================================================

const OUTPUT_DIR = path.join(
    __dirname,
    '../test-data'
);

const OUTPUT_FILE = path.join(
    OUTPUT_DIR,
    'pulse-cms-transaction-ids-custom.json'
);


// ============================================================
// VALIDATE ENV
// ============================================================

if (!START_DATE) {

    throw new Error(
        'START_DATE is missing in .env'
    );

}

if (!END_DATE) {

    throw new Error(
        'END_DATE is missing in .env'
    );

}


// ============================================================
// DATE HELPER
// ============================================================

function getDayFromDate(dateString) {

    const match =
        /^(\d{4})-(\d{2})-(\d{2})$/
            .exec(dateString);

    if (!match) {

        throw new Error(
            `Invalid date format: ${dateString}. ` +
            `Use YYYY-MM-DD`
        );

    }

    return String(
        Number(match[3])
    );

}


function getYearMonthFromDate(dateString) {

    const match =
        /^(\d{4})-(\d{2})-(\d{2})$/
            .exec(dateString);

    if (!match) {

        throw new Error(
            `Invalid date format: ${dateString}. ` +
            `Use YYYY-MM-DD`
        );

    }

    return {
        year: Number(match[1]),
        // 0-based, to match Date/monthNames indexing
        monthIndex: Number(match[2]) - 1
    };

}


const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];


// ========================================================
// NAVIGATE THE MUI CALENDAR TO A SPECIFIC MONTH/YEAR
//
// This is a DUAL-PANE range calendar -- two months are shown
// side by side at once (e.g. October 2026 + November 2026),
// each pane being its own `grid` with an accessible name of
// "<Month> <Year>" (confirmed via a live DOM snapshot). A
// custom range spanning two different months (e.g. Oct 30 ->
// Nov 1) was silently selecting the wrong day -- clicking the
// gridcell named "30" matched BOTH panes' "30" at once once
// both months were on screen. This waits until a pane with the
// target month/year exists, clicking "Previous month" /
// "Next month" (which shifts both panes together) until it
// does, reading the current position off the left-hand pane's
// plain text header (next to the icon-only view-toggle button).
// ========================================================

async function navigateCalendarToMonth(
    page,
    targetYear,
    targetMonthIndex
) {

    const targetLabel =
        `${MONTH_NAMES[targetMonthIndex]} ${targetYear}`;

    const leftPaneHeader =
        page.getByText(
            /^[A-Za-z]+\s+\d{4}$/
        ).first();

    for (
        let guard = 0;
        guard < 36;
        guard++
    ) {

        if (
            await page.getByRole('grid', { name: targetLabel }).count() > 0
        ) {

            return;

        }

        const headerText =
            (await leftPaneHeader.innerText()).trim();

        const match =
            headerText.match(/([A-Za-z]+)\s+(\d{4})/);

        if (!match) {

            throw new Error(
                `Could not read calendar header text: "${headerText}"`
            );

        }

        const currentMonthIndex =
            MONTH_NAMES.indexOf(match[1]);

        const currentYear =
            Number(match[2]);

        const currentValue =
            currentYear * 12 + currentMonthIndex;

        const targetValue =
            targetYear * 12 + targetMonthIndex;

        await page.locator(
            `button[aria-label="${currentValue < targetValue ? 'Next month' : 'Previous month'}"]`
        ).click();

        await page.waitForTimeout(300);

    }

    throw new Error(
        `Could not navigate calendar to ${targetLabel}`
    );

}


// Clicks a specific day. Both visible month panes turn out to
// share ONE combined `grid` role (confirmed via a live DOM
// snapshot -- a single grid named after the left pane's month
// contains both months' rowgroups), so scoping by grid name
// does NOT disambiguate "30" existing in both October and
// November. Each day button instead carries its own unique
// `data-timestamp` (epoch ms, computed in the BROWSER's local
// timezone the same way MUI does) -- used here to target the
// exact day unambiguously.

async function clickDayInMonth(
    page,
    year,
    monthIndex,
    day
) {

    await navigateCalendarToMonth(
        page,
        year,
        monthIndex
    );

    const targetTimestamp =
        await page.evaluate(
            ({ y, m, d }) => new Date(y, m, d).getTime(),
            { y: year, m: monthIndex, d: Number(day) }
        );

    await page.locator(
        `button[data-timestamp="${targetTimestamp}"]`
    ).click();

}


// ============================================================
// COLLECT TRANSACTION IDs
// ============================================================

async function collectTransactionIds(page) {

    console.log('');

    console.log(
        '================================================'
    );

    console.log(
        'Collecting transaction IDs...'
    );

    console.log(
        '================================================'
    );


    const transactionIds =
        new Set();


    // ========================================================
    // EXTRACT VISIBLE TRANSACTION IDS
    // ========================================================

    async function extractVisibleIds() {

        const links =
            page.locator(
                'a[href*="/charge-txn/"]'
            );


        const count =
            await links.count();


        for (
            let i = 0;
            i < count;
            i++
        ) {

            const href =
                await links
                    .nth(i)
                    .getAttribute(
                        'href'
                    );


            if (!href) {

                continue;

            }


            const match =
                href.match(
                    /\/charge-txn\/([^/?#]+)/
                );


            if (
                match &&
                match[1]
            ) {

                transactionIds.add(
                    match[1]
                );

            }

        }

    }


    // ========================================================
    // FIRST EXTRACTION
    // ========================================================

    await extractVisibleIds();


    let previousCount = 0;

    let noChangeCount = 0;


    // ========================================================
    // SCROLL AND COLLECT
    // ========================================================

    for (
        let attempt = 0;
        attempt < 100;
        attempt++
    ) {

        await page.mouse.wheel(
            0,
            1200
        );


        await page.waitForTimeout(
            700
        );


        await extractVisibleIds();


        const currentCount =
            transactionIds.size;


        console.log(
            `Collected transaction IDs: ${currentCount}`
        );


        if (
            currentCount ===
            previousCount
        ) {

            noChangeCount++;

        } else {

            noChangeCount = 0;

        }


        previousCount =
            currentCount;


        if (
            noChangeCount >= 5
        ) {

            break;

        }

    }


    return [
        ...transactionIds
    ];

}


// ============================================================
// SAVE JSON
// ============================================================

function saveTransactionIds(
    transactionIds
) {

    // ========================================================
    // CREATE DIRECTORY
    // ========================================================

    if (
        !fs.existsSync(
            OUTPUT_DIR
        )
    ) {

        fs.mkdirSync(
            OUTPUT_DIR,
            {
                recursive: true
            }
        );

    }


    // ========================================================
    // JSON DATA
    // ========================================================

    const output = {

        date_from:
            START_DATE,

        date_to:
            END_DATE,

        collected_at:
            new Date().toISOString(),

        total_transactions:
            transactionIds.length,

        transaction_ids:
            transactionIds

    };


    // ========================================================
    // WRITE JSON
    // ========================================================

    fs.writeFileSync(

        OUTPUT_FILE,

        JSON.stringify(
            output,
            null,
            2
        ),

        'utf8'

    );


    console.log('');

    console.log(
        'JSON file created:'
    );

    console.log(
        OUTPUT_FILE
    );

    console.log(
        `Total transactions: ${transactionIds.length}`
    );

}


// ============================================================
// SELECT CUSTOM DATE RANGE
// ============================================================

async function selectCustomDateRange(page) {

    console.log('');

    console.log(
        '================================================'
    );

    console.log(
        'SELECTING CUSTOM DATE RANGE'
    );

    console.log(
        '================================================'
    );


    // ========================================================
    // GET DAY NUMBERS FROM ENV
    // ========================================================

    const startDay =
        getDayFromDate(
            START_DATE
        );


    const endDay =
        getDayFromDate(
            END_DATE
        );


    const startYearMonth =
        getYearMonthFromDate(
            START_DATE
        );


    const endYearMonth =
        getYearMonthFromDate(
            END_DATE
        );


    console.log(
        `Start Date: ${START_DATE}`
    );

    console.log(
        `End Date  : ${END_DATE}`
    );

    console.log(
        `Start Day : ${startDay}`
    );

    console.log(
        `End Day   : ${endDay}`
    );


    // ========================================================
    // CLICK CUSTOM
    // ========================================================

    console.log('');

    console.log(
        'Opening Custom date selection...'
    );


    await page.getByRole('button', { name: 'Today' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('menuitem',{name: 'Custom'}).click();
    console.log(
        '✓ Custom selected'
    );


    await page.waitForTimeout(
        500
    );


    // ========================================================
    // SELECT START DATE
    // ========================================================

    console.log('');

    console.log(
        `Selecting start date: ${startDay} (${MONTH_NAMES[startYearMonth.monthIndex]} ${startYearMonth.year})`
    );


    await clickDayInMonth(
        page,
        startYearMonth.year,
        startYearMonth.monthIndex,
        startDay
    );


    console.log(
        `✓ Start date selected: ${startDay}`
    );


    await page.waitForTimeout(
        500
    );


    // ========================================================
    // SELECT END DATE
    // ========================================================

    console.log('');

    console.log(
        `Selecting end date: ${endDay} (${MONTH_NAMES[endYearMonth.monthIndex]} ${endYearMonth.year})`
    );


    await clickDayInMonth(
        page,
        endYearMonth.year,
        endYearMonth.monthIndex,
        endDay
    );


    console.log(
        `✓ End date selected: ${endDay}`
    );


    await page.waitForTimeout(
        500
    );


    // ========================================================
    // CLICK APPLY / CHECK BUTTON
    // ========================================================

    console.log('');

    console.log(
        'Applying date range...'
    );


    await page.locator(
        'button'
    ).nth(4).click();


    console.log(
        '✓ Date range applied'
    );


    // ========================================================
    // WAIT FOR DATA
    // ========================================================

    console.log('');

    console.log(
        'Waiting for filtered Bills data...'
    );


    await page.waitForTimeout(
        3000
    );


    try {

        await page.waitForLoadState(
            'networkidle',
            {
                timeout: 30000
            }
        );

    } catch {

        console.log(
            'Network did not become completely idle. Continuing...'
        );

    }


    console.log(
        '✓ Bills data loaded'
    );

}


// ============================================================
// MAIN TEST
// ============================================================

test(
    'Pulse CMS - Custom Date Transaction IDs',
    async ({
        page
    }) => {

        console.log('');

        console.log(
            '================================================'
        );

        console.log(
            '🚨 PULSE CUSTOM DATE TRANSACTION COLLECTION'
        );

        console.log(
            '================================================'
        );


        console.log(
            `Start Date: ${START_DATE}`
        );

        console.log(
            `End Date  : ${END_DATE}`
        );


        // ====================================================
        // OPEN PULSE CMS
        // ====================================================

        console.log('');

        console.log(
            'Opening Pulse CMS...'
        );


        await page.goto(
            PULSE_BILLS_URL,
            {
                waitUntil:
                    'domcontentloaded',

                timeout:
                    120000
            }
        );


        await page.waitForTimeout(
            3000
        );


        console.log(
            `Current URL: ${page.url()}`
        );


        // ====================================================
        // OPEN BILLS
        // ====================================================

        console.log('');

        console.log(
            'Opening Bills...'
        );


        const billsTab =
            page.getByRole(
                'tab',
                {
                    name: 'Bills'
                }
            );


        await billsTab.waitFor({

            state:
                'visible',

            timeout:
                30000

        });


        await billsTab.click();


        await page.waitForTimeout(
            1500
        );


        console.log(
            '✓ Bills opened'
        );


        // ====================================================
        // SELECT CUSTOM DATE
        // ====================================================

        await selectCustomDateRange(
            page
        );


        // ====================================================
        // COLLECT TRANSACTION IDs
        // ====================================================

        const transactionIds =
            await collectTransactionIds(
                page
            );


        // ====================================================
        // SAVE JSON
        // ====================================================

        saveTransactionIds(
            transactionIds
        );


        // ====================================================
        // FINAL REPORT
        // ====================================================

        console.log('');

        console.log(
            '================================================'
        );

        console.log(
            'CUSTOM DATE COLLECTION COMPLETED'
        );

        console.log(
            '================================================'
        );

        console.log(
            `Date Range: ${START_DATE} → ${END_DATE}`
        );

        console.log(
            `Transactions Found: ${transactionIds.length}`
        );

        console.log(
            `Output File: ${OUTPUT_FILE}`
        );

        console.log(
            '================================================'
        );

    }
);