import { test } from '@playwright/test';
import fs from 'fs';

test.use({
    storageState: 'playwright/.auth/mymotor-user.json'
});

// ============================================================
// KNOWN BACKFILLED SESSION IDs
//
// session-backfill.spec.js creates sessions that sort to the
// top of this list by creation time, but whose displayed
// "Started At" is an old historical date -- a run of 10+ of
// these in a row at the top falsely trips the "stop after N
// consecutive older-than-target rows" pagination heuristic
// below, before real target-day sessions are ever reached.
// Loaded from the backfill script's own results CSV so this
// stays correct automatically as more sessions get backfilled.
// ============================================================

function loadKnownBackfilledSessionIds() {

    const resultsFile = 'reports/session-backfill-results.csv';

    if (!fs.existsSync(resultsFile)) {

        return new Set();

    }

    const lines = fs.readFileSync(resultsFile, 'utf8').split('\n').filter(Boolean);

    if (lines.length < 2) {

        return new Set();

    }

    const headers = lines[0].split(',').map(h => h.replace(/"/g, ''));
    const sessionIdCol = headers.indexOf('created_session_id');

    if (sessionIdCol === -1) {

        return new Set();

    }

    const ids = new Set();

    for (const line of lines.slice(1)) {

        const cells = line.split(',').map(c => c.replace(/"/g, ''));
        const id = cells[sessionIdCol];

        if (id) {
            ids.add(id);
        }

    }

    return ids;

}

test(
    'Collect Yesterday My Motor Session IDs',
    async ({ page }) => {

        // ==========================================
        // CONFIGURATION
        // ==========================================

        const outputFile =
            'test-data/mymotor-session-ids.json';


        // ==========================================
        // CALCULATE YESTERDAY
        // ==========================================

        const today =
            new Date();

        const yesterday =
            new Date(today);

        yesterday.setDate(
            today.getDate() - 1
        );


        const yesterdayMonth =
            yesterday.toLocaleString(
                'en-US',
                {
                    month: 'short'
                }
            );

        const yesterdayDay =
            yesterday.getDate();


        console.log(
            '=========================================='
        );

        console.log(
            `Collecting My Motor sessions for: ${yesterdayMonth} ${yesterdayDay}`
        );

        console.log(
            '=========================================='
        );


        // ==========================================
        // OPEN MY MOTOR
        // ==========================================

        await page.goto(
            'https://support-ev.mymotor.one/',
            {
                waitUntil: 'domcontentloaded'
            }
        );


        console.log(
            'My Motor EV Ops opened'
        );


        // ==========================================
        // OPEN SESSIONS
        // ==========================================

        await page
            .getByRole(
                'button',
                {
                    name: 'Sessions',
                    exact: true
                }
            )
            .click();


        console.log(
            'Sessions section opened'
        );


        await page.waitForTimeout(
            2000
        );


        // ==========================================
        // SESSION ID STORAGE
        // ==========================================

        const sessionIds =
            new Set();


        let pageNumber =
            1;

        let shouldStop =
            false;


        // ==========================================
        // OLD ROW TOLERANCE
        //
        // My Motor's backfill mechanism can create a
        // missing session late, so an old session
        // (e.g. Sep 3) can appear inserted after much
        // newer ones (e.g. Sep 28) -- out of
        // chronological order. Stopping on the very
        // first old row would truncate collection and
        // silently miss real sessions listed after it.
        // Only stop once we've seen many consecutive
        // old rows in a row (roughly a full page of
        // nothing but old sessions), which tolerates a
        // stray backfilled row without waiting forever.
        // ==========================================

        const OLD_ROW_TOLERANCE =
            10;

        let consecutiveOldRows =
            0;

        const knownBackfilledSessionIds =
            loadKnownBackfilledSessionIds();

        console.log(
            `Known backfilled session IDs loaded (excluded from old-row stop count): ${knownBackfilledSessionIds.size}`
        );


        // ==========================================
        // PAGINATION LOOP
        // ==========================================

        while (
            !shouldStop
        ) {

            console.log(
                '------------------------------------------'
            );

            console.log(
                `Processing My Motor Page ${pageNumber}`
            );

            console.log(
                '------------------------------------------'
            );


            // ==========================================
            // GET TABLE ROWS
            // ==========================================

            const rows =
                page.locator(
                    'table tbody tr'
                );


            const rowCount =
                await rows.count();


            console.log(
                `Found ${rowCount} sessions`
            );


            // ==========================================
            // PROCESS EACH ROW
            // ==========================================

            for (
                let i = 0;
                i < rowCount;
                i++
            ) {

                const row =
                    rows.nth(i);


                const rowText =
                    await row.innerText();


                const lines =
                    rowText
                        .split('\n')
                        .map(
                            line =>
                                line.trim()
                        )
                        .filter(
                            Boolean
                        );


                // ==========================================
                // FIRST LINE = SESSION PID
                // ==========================================

                const sessionId =
                    lines[0];


                // ==========================================
                // FIND DATE/TIME
                // ==========================================

                const dateMatch =
                    rowText.match(
                        /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+\d{1,2}:\d{2}\s+(AM|PM)\b/i
                    );


                if (
                    !dateMatch
                ) {

                    console.log(
                        `Could not find date for session: ${sessionId}`
                    );

                    continue;
                }


                const sessionDateText =
                    dateMatch[0];


                // ==========================================
                // EXTRACT MONTH + DAY
                // ==========================================

                const dateParts =
                    sessionDateText.match(
                        /([A-Za-z]+)\s+(\d+)/
                    );


                if (
                    !dateParts
                ) {

                    continue;
                }


                const sessionMonth =
                    dateParts[1];

                const sessionDay =
                    Number(
                        dateParts[2]
                    );


                // ==========================================
                // CHECK IF YESTERDAY
                // ==========================================

                const isYesterday =
                    sessionMonth.toLowerCase() ===
                        yesterdayMonth.toLowerCase()
                    &&
                    sessionDay ===
                        yesterdayDay;


                // ==========================================
                // SESSION IS FROM YESTERDAY
                // ==========================================

                if (
                    isYesterday
                ) {

                    sessionIds.add(
                        sessionId
                    );


                    console.log(
                        `✓ Collected: ${sessionId} | ${sessionDateText}`
                    );


                    // Found a good row -- reset the old-row
                    // streak, since we're clearly not past
                    // the target range yet.
                    consecutiveOldRows =
                        0;

                }


                // ==========================================
                // SKIP KNOWN BACKFILLED SESSIONS
                //
                // Already collected above if in range -- just
                // don't let their old historical date count
                // toward the "stop after N old rows" streak.
                // ==========================================

                if (
                    knownBackfilledSessionIds.has(
                        sessionId
                    )
                ) {

                    console.log(
                        `Known backfilled session -- not counted toward old-row stop: ${sessionId}`
                    );

                    continue;

                }


                // ==========================================
                // DETERMINE IF SESSION IS OLDER
                // ==========================================

                const parsedSessionDate =
                    new Date(
                        `${sessionMonth} ${sessionDay}, ${today.getFullYear()} ${sessionDateText.split(',')[1]}`
                    );


                const startOfYesterday =
                    new Date(
                        yesterday
                    );

                startOfYesterday.setHours(
                    0,
                    0,
                    0,
                    0
                );


                const startOfToday =
                    new Date(
                        today
                    );

                startOfToday.setHours(
                    0,
                    0,
                    0,
                    0
                );


                if (
                    parsedSessionDate <
                    startOfYesterday
                ) {

                    consecutiveOldRows++;

                    console.log(
                        `Older session: ${sessionId} (${consecutiveOldRows}/${OLD_ROW_TOLERANCE} consecutive)`
                    );


                    if (
                        consecutiveOldRows >=
                        OLD_ROW_TOLERANCE
                    ) {

                        console.log(
                            `Reached ${OLD_ROW_TOLERANCE} consecutive older sessions -- stopping.`
                        );

                        shouldStop =
                            true;

                        break;
                    }

                    // Don't break here -- a stray
                    // backfilled old row shouldn't stop us
                    // from scanning the rest of this page,
                    // since later rows may still be
                    // in-range.
                    continue;
                }

            }


            // ==========================================
            // STOP IF OLDER SESSION FOUND
            // ==========================================

            if (
                shouldStop
            ) {

                console.log(
                    'Reached sessions older than yesterday.'
                );

                break;
            }


            // ==========================================
            // NEXT BUTTON
            // ==========================================

            const nextButton =
                page.locator(
                    'xpath=//*[@id="root"]/div/div/main/div/div[3]/div[2]/div[2]/button[2]'
                );


            // ==========================================
            // CHECK NEXT BUTTON
            // ==========================================

            if (
                await nextButton.count() === 0
            ) {

                console.log(
                    'Next button not found.'
                );

                break;
            }


            const disabled =
                await nextButton.isDisabled();


            if (
                disabled
            ) {

                console.log(
                    'Next button is disabled.'
                );

                break;
            }


            // ==========================================
            // CLICK NEXT
            // ==========================================

            console.log(
                'Clicking Next page...'
            );


            await nextButton.click();


            await page.waitForTimeout(
                2000
            );


            pageNumber++;

        }


        // ==========================================
        // CONVERT SET TO ARRAY
        // ==========================================

        const sessionIdList =
            Array.from(
                sessionIds
            );


        // ==========================================
        // CREATE OUTPUT DIRECTORY
        // ==========================================

        if (
            !fs.existsSync(
                'test-data'
            )
        ) {

            fs.mkdirSync(
                'test-data',
                {
                    recursive: true
                }
            );

        }


        // ==========================================
        // CREATE OUTPUT
        // ==========================================

        const output = {

            date:
                `${yesterdayMonth} ${yesterdayDay}`,

            collected_at:
                new Date().toISOString(),

            total_sessions:
                sessionIdList.length,

            session_ids:
                sessionIdList

        };


        // ==========================================
        // SAVE FILE
        // ==========================================

        fs.writeFileSync(

            outputFile,

            JSON.stringify(
                output,
                null,
                2
            )

        );


        // ==========================================
        // FINAL RESULT
        // ==========================================

        console.log(
            '=========================================='
        );

        console.log(
            'My Motor Session Collection Completed'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `Total Yesterday Sessions: ${sessionIdList.length}`
        );

        console.log(
            `Output File: ${outputFile}`
        );

        console.log(
            '=========================================='
        );


        sessionIdList.forEach(
            (
                id,
                index
            ) => {

                console.log(
                    `${index + 1}. ${id}`
                );

            }
        );

    }
);