const { test } = require('@playwright/test');
const fs = require('fs');
require('dotenv').config();

test(
    'Collect Yesterday OCPI Client Session IDs',
    async ({ page }) => {

        // ==========================================
        // CONFIGURATION
        // ==========================================

        const outputFile =
            'test-data/ocpi-session-ids.json';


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


        const pad =
            (n) => String(n).padStart(2, '0');

        const yesterdayISO =
            `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;


        // ==========================================
        // 3-DAY FILTER RANGE (DAY BEFORE YESTERDAY -> TODAY)
        //
        // The OCPI Hub UI's single-day filter sometimes
        // places a genuine "yesterday" session under "day
        // before yesterday" instead. Widening the applied
        // filter to 3 days avoids losing those sessions; we
        // still only KEEP rows whose own "Started" timestamp
        // actually falls on yesterday (see the pagination
        // loop below).
        // ==========================================

        const dayBeforeYesterday =
            new Date(yesterday);

        dayBeforeYesterday.setDate(
            yesterday.getDate() - 1
        );

        const filterStartISO =
            `${dayBeforeYesterday.getFullYear()}-${pad(dayBeforeYesterday.getMonth() + 1)}-${pad(dayBeforeYesterday.getDate())}`;

        const filterEndISO =
            `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;


        console.log(
            '=========================================='
        );

        console.log(
            `Collecting OCPI sessions for: ${yesterdayISO}`
        );

        console.log(
            '=========================================='
        );


        // ==========================================
        // LOGIN TO OCPI HUB
        // ==========================================

        await page.goto(
            'https://ocpi-hub-ui.mymotor.one/login',
            {
                waitUntil: 'domcontentloaded'
            }
        );

        console.log(
            'OCPI Hub login page opened'
        );

        await page
            .locator(
                'input[type="email"], input[name="email"]'
            )
            .first()
            .fill(
                process.env.OCPI_EMAIL
            );

        await page
            .locator(
                'input[type="password"]'
            )
            .first()
            .fill(
                process.env.OCPI_PASSWORD
            );

        await page
            .getByRole(
                'button',
                {
                    name: 'Sign in'
                }
            )
            .click();

        console.log(
            'Signed in to OCPI Hub'
        );

        await page.waitForTimeout(
            3000
        );


        // ==========================================
        // OPEN EMSP SESSIONS
        // ==========================================

        await page.goto(
            'https://ocpi-hub-ui.mymotor.one/emsp-sessions',
            {
                waitUntil: 'domcontentloaded'
            }
        );

        console.log(
            'OCPI Hub eMSP Sessions page opened'
        );

        await page.waitForTimeout(
            2000
        );


        // ==========================================
        // SET DATE RANGE -- WIDENED TO 3 DAYS
        //
        // The OCPI Hub UI's single-day filter sometimes
        // misplaces a genuine "yesterday" session under
        // "day before yesterday". Instead of filtering
        // exactly to yesterday, we apply a wider 3-day
        // range (day before yesterday -> today) so none of
        // those sessions get excluded by the filter itself,
        // then pick out only true "yesterday" rows by their
        // own "Started" timestamp in the pagination loop
        // below.
        // ==========================================

        const dateInputs =
            page.locator(
                'input[type="date"]'
            );


        await dateInputs
            .nth(0)
            .fill(
                filterStartISO
            );

        await dateInputs
            .nth(1)
            .fill(
                filterEndISO
            );

        console.log(
            `Date filter set to: ${filterStartISO} -> ${filterEndISO} (3-day range)`
        );


        await page
            .getByRole(
                'button',
                {
                    name: 'Apply'
                }
            )
            .click();

        console.log(
            'Filter applied'
        );

        await page.waitForTimeout(
            3000
        );


        // ==========================================
        // LOOK UP "PARTY" / "STARTED" COLUMN INDICES
        //
        // This table has had columns inserted into it
        // twice already (a "Source" column, then a
        // "Master ID" column), silently shifting fixed
        // indices and breaking collection. Instead of
        // hardcoding column numbers again, read them off
        // the live `th` headers every run.
        // ==========================================

        const headerLabels =
            await page.locator('th').allInnerTexts();

        const partyColumnIndex =
            headerLabels.indexOf('Party');

        const startedColumnIndex =
            headerLabels.indexOf('Started');

        const locationColumnIndex =
            headerLabels.indexOf('Location');

        if (
            partyColumnIndex === -1 ||
            startedColumnIndex === -1 ||
            locationColumnIndex === -1
        ) {

            throw new Error(
                `Could not find "Party"/"Started"/"Location" columns in table headers: ${JSON.stringify(headerLabels)}`
            );

        }

        console.log(
            `Column indices -- Party: ${partyColumnIndex}, Started: ${startedColumnIndex}`
        );


        // ==========================================
        // SESSION ID STORAGE
        // ==========================================

        const clientSessionIds =
            new Set();

        const partyByClientSessionId =
            new Map();

        const locationByClientSessionId =
            new Map();


        let pageNumber =
            1;

        let shouldStop =
            false;


        // ==========================================
        // "STARTED" DATE BOUNDARIES (LOCAL TIME)
        //
        // With the UI date filter disabled, the list is
        // unfiltered and sorted newest-first. We read each
        // row's own "Started" column and only keep rows
        // that actually fall on yesterday's date.
        // ==========================================

        const startOfYesterday =
            new Date(
                yesterday.getFullYear(),
                yesterday.getMonth(),
                yesterday.getDate()
            );

        const startOfToday =
            new Date(
                today.getFullYear(),
                today.getMonth(),
                today.getDate()
            );


        // Same backfill-tolerant stop pattern used by the
        // My Motor session collector: don't stop on the very
        // first older-than-yesterday row, since rows can be
        // out of strict order. Stop once several in a row
        // are older.

        const OLD_ROW_TOLERANCE =
            10;

        let consecutiveOldRows =
            0;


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
                `Processing OCPI Page ${pageNumber}`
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
                `Found ${rowCount} sessions on this page`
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


                // Client session ID lives in the 2nd
                // <td> as a truncated <span> whose
                // `title` attribute holds the full ID.

                const clientSessionSpan =
                    row
                        .locator('td')
                        .nth(1)
                        .locator('span[title]')
                        .first();


                if (
                    await clientSessionSpan.count() === 0
                ) {

                    continue;

                }


                const fullId =
                    await clientSessionSpan.getAttribute(
                        'title'
                    );


                if (
                    !fullId
                ) {

                    continue;

                }


                // ==========================================
                // PARSE "STARTED" COLUMN (index looked up
                // from live headers above)
                // ==========================================

                const startedText =
                    (
                        await row
                            .locator('td')
                            .nth(startedColumnIndex)
                            .innerText()
                    ).trim();


                const startedDate =
                    new Date(
                        startedText
                    );


                if (
                    Number.isNaN(
                        startedDate.getTime()
                    )
                ) {

                    console.log(
                        `Could not parse Started date: "${startedText}" for ${fullId}`
                    );

                    continue;

                }


                const isYesterday =
                    startedDate >= startOfYesterday &&
                    startedDate < startOfToday;


                if (
                    isYesterday
                ) {

                    clientSessionIds.add(
                        fullId
                    );


                    // Party code (e.g. HYD, TCZ), plain text.

                    const party =
                        (
                            await row
                                .locator('td')
                                .nth(partyColumnIndex)
                                .innerText()
                        ).trim();

                    partyByClientSessionId.set(
                        fullId,
                        party
                    );


                    // Actual dashboard location UUID -- NOT
                    // the human-readable Master ID that the
                    // OCPI Hub API's own "location_id" field
                    // returns.

                    const locationId =
                        (
                            await row
                                .locator('td')
                                .nth(locationColumnIndex)
                                .innerText()
                        ).trim();

                    locationByClientSessionId.set(
                        fullId,
                        locationId
                    );


                    console.log(
                        `✓ Collected: ${fullId} | Party: ${party} | Started: ${startedText}`
                    );


                    // Found an in-range row -- reset the
                    // old-row streak.
                    consecutiveOldRows =
                        0;

                    continue;

                }


                if (
                    startedDate < startOfYesterday
                ) {

                    consecutiveOldRows++;

                    console.log(
                        `Older session: ${fullId} | Started: ${startedText} (${consecutiveOldRows}/${OLD_ROW_TOLERANCE} consecutive)`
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

                }

                // Rows newer than yesterday (i.e. today) are
                // simply skipped without affecting the
                // old-row streak.

            }


            // ==========================================
            // STOP IF OLDER SESSIONS FOUND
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
                page.getByRole(
                    'button',
                    {
                        name: 'Next',
                        exact: true
                    }
                );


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
                    'Next button is disabled -- last page reached.'
                );

                break;

            }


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

        const clientSessionIdList =
            Array.from(
                clientSessionIds
            );

        const sessionsWithParty =
            clientSessionIdList.map(
                id => ({
                    client_session_id: id,
                    party: partyByClientSessionId.get(id) ?? null,
                    dashboard_location_id: locationByClientSessionId.get(id) ?? null
                })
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
        // SAVE OUTPUT
        // ==========================================

        const output = {

            date:
                yesterdayISO,

            collected_at:
                new Date().toISOString(),

            total_sessions:
                clientSessionIdList.length,

            client_session_ids:
                clientSessionIdList,

            sessions:
                sessionsWithParty

        };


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
            'OCPI Session Collection Completed'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `Total Yesterday OCPI Sessions: ${clientSessionIdList.length}`
        );

        console.log(
            `Output File: ${outputFile}`
        );

        console.log(
            '=========================================='
        );

        clientSessionIdList.forEach(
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
