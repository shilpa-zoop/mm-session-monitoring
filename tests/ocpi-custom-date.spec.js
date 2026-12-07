const { test } = require('@playwright/test');
const fs = require('fs');
require('dotenv').config();

const START_DATE = process.env.START_DATE;
const END_DATE = process.env.END_DATE;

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

test(
    'Collect Custom Date OCPI Client Session IDs',
    async ({ page }) => {

        // ==========================================
        // CONFIGURATION
        // ==========================================

        const outputFile =
            'test-data/ocpi-session-ids-custom.json';


        console.log(
            '=========================================='
        );

        console.log(
            `Collecting OCPI sessions for: ${START_DATE} → ${END_DATE}`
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
        // SET DATE RANGE
        // ==========================================

        const dateInputs =
            page.locator(
                'input[type="date"]'
            );


        await dateInputs
            .nth(0)
            .fill(
                START_DATE
            );

        await dateInputs
            .nth(1)
            .fill(
                END_DATE
            );

        console.log(
            `Date filter set to: ${START_DATE} → ${END_DATE}`
        );


        // ==========================================
        // APPLY FILTER
        // ==========================================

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
        // LOOK UP "PARTY" COLUMN INDEX
        //
        // This table has had columns inserted into it
        // more than once (a "Source" column, then a
        // "Master ID" column), silently shifting fixed
        // indices. Read it off the live `th` headers
        // every run instead of hardcoding a number.
        // ==========================================

        const headerLabels =
            await page.locator('th').allInnerTexts();

        const partyColumnIndex =
            headerLabels.indexOf('Party');

        const locationColumnIndex =
            headerLabels.indexOf('Location');

        if (
            partyColumnIndex === -1 ||
            locationColumnIndex === -1
        ) {

            throw new Error(
                `Could not find "Party"/"Location" columns in table headers: ${JSON.stringify(headerLabels)}`
            );

        }

        console.log(
            `Column indices -- Party: ${partyColumnIndex}, Location: ${locationColumnIndex}`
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


        // ==========================================
        // PAGINATION LOOP
        // ==========================================

        while (true) {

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
                    fullId
                ) {

                    clientSessionIds.add(
                        fullId
                    );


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
                        `✓ Collected: ${fullId} | Party: ${party}`
                    );

                }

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

            date_from:
                START_DATE,

            date_to:
                END_DATE,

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
            'OCPI Custom Date Session Collection Completed'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `Date Range: ${START_DATE} → ${END_DATE}`
        );

        console.log(
            `Total OCPI Sessions: ${clientSessionIdList.length}`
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
