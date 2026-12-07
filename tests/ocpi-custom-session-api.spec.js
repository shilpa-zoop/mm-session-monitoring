const { test } = require('@playwright/test');
const fs = require('fs');
const { requireEnv } = require('./helpers/env.js');

// ============================================================
// OCPI HUB SESSION API COLLECTION
// ============================================================

test(
    'Fetch OCPI Hub session details (custom date)',
    async ({ request }) => {

        // ====================================================
        // FILE PATHS
        // ====================================================

        const inputFile =
            'test-data/ocpi-session-ids-custom.json';

        const jsonOutputFile =
            'test-data/ocpi-custom-session-details.json';

        const csvOutputFile =
            'test-data/ocpi-custom-session-details.csv';

        const failureOutputFile =
            'test-data/ocpi-custom-session-api-failures.json';


        // ====================================================
        // OCPI HUB API
        // ====================================================

        const baseUrl =
            'https://ocpi-hub-api.mymotor.one';


        // ====================================================
        // X-OCPI-HUB-KEY
        // PUT YOUR ACTUAL X-OCPI-HUB-KEY HERE
        // Do not share the key.
        // ====================================================

        const OCPI_HUB_KEY =
            requireEnv('OCPI_HUB_KEY');


        // ====================================================
        // CHECK TEST-DATA FOLDER
        // ====================================================

        if (
            !fs.existsSync('test-data')
        ) {

            fs.mkdirSync(
                'test-data',
                {
                    recursive: true
                }
            );

        }


        // ====================================================
        // CHECK INPUT FILE
        // ====================================================

        if (
            !fs.existsSync(inputFile)
        ) {

            throw new Error(
                `Input file not found: ${inputFile}`
            );

        }


        // ====================================================
        // READ CLIENT SESSION IDs
        // ====================================================

        console.log('');
        console.log(
            '=========================================='
        );
        console.log(
            'OCPI HUB SESSION API COLLECTION'
        );
        console.log(
            '=========================================='
        );

        console.log(
            `Reading file: ${inputFile}`
        );


        const inputData =
            JSON.parse(
                fs.readFileSync(
                    inputFile,
                    'utf-8'
                )
            );


        const clientSessionIds =
            inputData.client_session_ids;


        if (
            !Array.isArray(clientSessionIds)
        ) {

            throw new Error(
                'client_session_ids must be an array in ocpi-session-ids.json'
            );

        }


        // ====================================================
        // PARTY LOOKUP (e.g. HYD, TCZ -- scraped from the
        // eMSP Sessions table, not available from the API)
        // ====================================================

        const partyByClientSessionId =
            new Map();

        const dashboardLocationByClientSessionId =
            new Map();

        if (
            Array.isArray(inputData.sessions)
        ) {

            for (
                const session
                of inputData.sessions
            ) {

                partyByClientSessionId.set(
                    session.client_session_id,
                    session.party ?? null
                );

                dashboardLocationByClientSessionId.set(
                    session.client_session_id,
                    session.dashboard_location_id ?? null
                );

            }

        }


        console.log(
            `Total sessions found: ${clientSessionIds.length}`
        );

        console.log('');


        // ====================================================
        // RESULTS
        // ====================================================

        const sessionDetails = [];

        const failedSessions = [];


        // ====================================================
        // LOOP THROUGH ALL CLIENT SESSION IDs
        // ====================================================

        for (
            let i = 0;
            i < clientSessionIds.length;
            i++
        ) {

            const clientSessionId =
                clientSessionIds[i];


            console.log(
                '------------------------------------------'
            );

            console.log(
                `Processing ${i + 1}/${clientSessionIds.length}`
            );

            console.log(
                `Client Session ID: ${clientSessionId}`
            );


            try {

                const response =
                    await request.get(

                        `${baseUrl}/emsp/client-sessions/${clientSessionId}`,

                        {

                            headers: {

                                'x-ocpi-hub-key':
                                    OCPI_HUB_KEY,

                                'Accept':
                                    'application/json'

                            }

                        }

                    );


                const statusCode =
                    response.status();


                console.log(
                    `HTTP Status: ${statusCode}`
                );


                if (
                    !response.ok()
                ) {

                    console.log(
                        `❌ Failed: HTTP ${statusCode}`
                    );


                    failedSessions.push({

                        client_session_id:
                            clientSessionId,

                        status_code:
                            statusCode,

                        error:
                            `HTTP ${statusCode}`

                    });


                    continue;

                }


                const responseBody =
                    await response.json();


                const data =
                    responseBody.data;


                if (
                    !data
                ) {

                    console.log(
                        '❌ API response missing data'
                    );


                    failedSessions.push({

                        client_session_id:
                            clientSessionId,

                        status_code:
                            statusCode,

                        error:
                            'API response missing data'

                    });


                    continue;

                }


                // ====================================================
                // CREATE SESSION RECORD (ONLY USEFUL FIELDS)
                // ====================================================

                const sessionRecord = {

                    client_session_id:
                        data.client_session_id ?? null,

                    party:
                        partyByClientSessionId.get(clientSessionId) ?? null,

                    location_id:
                        data.location_id ?? null,

                    dashboard_location_id:
                        dashboardLocationByClientSessionId.get(clientSessionId) ?? null,

                    evse_uid:
                        data.evse_uid ?? null,

                    connector_id:
                        data.connector_id ?? null,

                    status:
                        data.status ?? null,

                    session_reference_id:
                        data.session_reference_id ?? null,

                    requested_value:
                        data.requested_value ?? null,

                    request_type:
                        data.request_type ?? null,

                    amount_with_tax:
                        data.amount_with_tax ?? null,

                    amount_without_tax:
                        data.amount_without_tax ?? null,

                    start_time:
                        data.start_time ?? null,

                    end_time:
                        data.end_time ?? null,

                    start_meter:
                        data.start_meter ?? null,

                    end_meter:
                        data.end_meter ?? null,

                    initial_soc:
                        data.initial_soc ?? null,

                    current_soc:
                        data.current_soc ?? null,

                    energy_delivered_so_far:
                        data.energy_delivered_so_far ?? null,

                    power:
                        data.power ?? null,

                    current:
                        data.current ?? null,

                    remarks:
                        data.remarks ?? null

                };


                sessionDetails.push(
                    sessionRecord
                );


                console.log(
                    '✅ Session collected successfully'
                );

                console.log(
                    `Status: ${sessionRecord.status}`
                );

                console.log(
                    `Energy Delivered: ${sessionRecord.energy_delivered_so_far} kWh`
                );

                console.log(
                    `Amount (incl tax): ₹${sessionRecord.amount_with_tax}`
                );


            } catch (
                error
            ) {

                console.log(
                    `❌ Error while processing ${clientSessionId}`
                );

                console.log(
                    error.message
                );


                failedSessions.push({

                    client_session_id:
                        clientSessionId,

                    status_code:
                        null,

                    error:
                        error.message

                });

            }

        }


        // ============================================================
        // SAVE JSON FILE
        // ============================================================

        console.log('');
        console.log(
            '=========================================='
        );

        console.log(
            'SAVING JSON FILE'
        );

        console.log(
            '=========================================='
        );


        fs.writeFileSync(

            jsonOutputFile,

            JSON.stringify(
                sessionDetails,
                null,
                2
            ),

            'utf-8'

        );


        console.log(
            `✅ JSON created: ${jsonOutputFile}`
        );


        // ============================================================
        // CREATE CSV
        // ============================================================

        console.log('');
        console.log(
            '=========================================='
        );

        console.log(
            'CREATING CSV FILE'
        );

        console.log(
            '=========================================='
        );


        const csvHeaders = [

            'client_session_id',

            'party',

            'location_id',

            'dashboard_location_id',

            'evse_uid',

            'connector_id',

            'status',

            'session_reference_id',

            'requested_value',

            'request_type',

            'amount_with_tax',

            'amount_without_tax',

            'start_time',

            'end_time',

            'start_meter',

            'end_meter',

            'initial_soc',

            'current_soc',

            'energy_delivered_so_far',

            'power',

            'current',

            'remarks'

        ];


        const escapeCsvValue =
            (value) => {

                if (
                    value === null ||
                    value === undefined
                ) {

                    return '';

                }


                const stringValue =
                    String(value);


                const escapedValue =
                    stringValue.replace(
                        /"/g,
                        '""'
                    );


                if (

                    escapedValue.includes(',')

                    ||

                    escapedValue.includes('"')

                    ||

                    escapedValue.includes('\n')

                    ||

                    escapedValue.includes('\r')

                ) {

                    return `"${escapedValue}"`;

                }


                return escapedValue;

            };


        const csvRows = [];


        csvRows.push(

            csvHeaders
                .map(
                    escapeCsvValue
                )
                .join(',')

        );


        for (
            const session
            of sessionDetails
        ) {

            const csvRow =

                csvHeaders.map(

                    header =>

                        escapeCsvValue(

                            session[header]

                        )

                );


            csvRows.push(

                csvRow.join(',')

            );

        }


        const csvContent =

            csvRows.join(
                '\n'
            );


        fs.writeFileSync(

            csvOutputFile,

            csvContent,

            'utf-8'

        );


        if (
            fs.existsSync(
                csvOutputFile
            )
        ) {

            console.log(
                `✅ CSV created successfully: ${csvOutputFile}`
            );

            console.log(
                `CSV data rows: ${sessionDetails.length}`
            );

        } else {

            console.log(
                '❌ CSV file was NOT created'
            );

        }


        // ============================================================
        // SAVE FAILED SESSIONS
        // ============================================================

        fs.writeFileSync(

            failureOutputFile,

            JSON.stringify(

                failedSessions,

                null,

                2

            ),

            'utf-8'

        );


        console.log(
            `✅ Failure report created: ${failureOutputFile}`
        );


        // ============================================================
        // FINAL SUMMARY
        // ============================================================

        console.log('');
        console.log('');
        console.log(
            '=========================================='
        );

        console.log(
            'OCPI HUB API COLLECTION COMPLETED'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `Total Client Session IDs : ${clientSessionIds.length}`
        );

        console.log(
            `Successful API Calls     : ${sessionDetails.length}`
        );

        console.log(
            `Failed API Calls         : ${failedSessions.length}`
        );

        console.log(
            '------------------------------------------'
        );

        console.log(
            `JSON File                : ${jsonOutputFile}`
        );

        console.log(
            `CSV File                 : ${csvOutputFile}`
        );

        console.log(
            `Failure File              : ${failureOutputFile}`
        );

        console.log(
            '=========================================='
        );


        if (
            failedSessions.length > 0
        ) {

            console.log('');

            console.log(
                'FAILED SESSIONS'
            );

            console.log(
                '------------------------------------------'
            );


            failedSessions.forEach(

                (
                    failedSession,
                    index
                ) => {

                    console.log(

                        `${index + 1}. ` +

                        `${failedSession.client_session_id} ` +

                        `| ${failedSession.error}`

                    );

                }

            );

        }

    }
);
