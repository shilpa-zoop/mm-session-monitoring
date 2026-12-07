import { test } from '@playwright/test';
import fs from 'fs';
import { requireEnv } from './helpers/env.js';
import dotenv from 'dotenv';

dotenv.config();

// ============================================================
// MY MOTOR SESSION API COLLECTION
// ============================================================

test(
    'Fetch My Motor session details',
    async ({ request }) => {

        // ====================================================
        // FILE PATHS
        // ====================================================

        const inputFile =
            'test-data/mymotor-session-ids-custom.json';

        const jsonOutputFile =
            'test-data/custom date-mymotor-session-details.json';

        const csvOutputFile =
            'test-data/custom date-mymotor-session-details.csv';

        const failureOutputFile =
            'test-data/custom date-mymotor-session-api-failures.json';


        // ====================================================
        // MY MOTOR API
        // ====================================================

        const baseUrl =
            'https://prod-ev-roaming-hub.mymotor.one';


        // ====================================================
        // X-ACCESS-KEY
        // PUT YOUR ACTUAL X-ACCESS-KEY HERE
        // ====================================================

        const MYMOTOR_ACCESS_KEY =
            requireEnv('MYMOTOR_ACCESS_KEY');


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
        // READ SESSION IDs
        // ====================================================

        console.log('');
        console.log(
            '=========================================='
        );
        console.log(
            'MY MOTOR SESSION API COLLECTION'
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


        // ====================================================
        // CHECK FILE DATES MATCH .env START_DATE / END_DATE
        // (session IDs come from mymotor-custom-date.spec.js;
        //  if that step was skipped, the file holds old dates)
        // ====================================================

        const { START_DATE, END_DATE } = process.env;

        console.log(
            `Session IDs file dates: ${inputData.date_from} → ${inputData.date_to} ` +
            `(collected ${inputData.collected_at})`
        );

        if (
            START_DATE && END_DATE &&
            (inputData.date_from !== START_DATE || inputData.date_to !== END_DATE)
        ) {

            throw new Error(
                `Session IDs file is for ${inputData.date_from} → ${inputData.date_to}, ` +
                `but .env has ${START_DATE} → ${END_DATE}. ` +
                'Run tests/mymotor-custom-date.spec.js first to collect session IDs for the new dates.'
            );

        }


        // ====================================================
        // GET SESSION IDS
        // ====================================================

        const sessionIds =
            inputData.session_ids;


        // ====================================================
        // VALIDATE SESSION IDS
        // ====================================================

        if (
            !Array.isArray(sessionIds)
        ) {

            throw new Error(
                'session_ids must be an array in mymotor-session-ids-custom.json'
            );

        }


        console.log(
            `Total sessions found: ${sessionIds.length}`
        );

        console.log('');


        // ====================================================
        // SUCCESSFUL SESSION RESULTS
        // ====================================================

        const sessionDetails = [];


        // ====================================================
        // FAILED SESSION RESULTS
        // ====================================================

        const failedSessions = [];


        // ====================================================
        // LOOP THROUGH ALL SESSION IDs
        // ====================================================

        for (
            let i = 0;
            i < sessionIds.length;
            i++
        ) {

            const sessionId =
                sessionIds[i];


            console.log(
                '------------------------------------------'
            );

            console.log(
                `Processing ${i + 1}/${sessionIds.length}`
            );

            console.log(
                `Session ID: ${sessionId}`
            );


            try {

                // ====================================================
                // CALL MY MOTOR SESSION API
                // ====================================================

                const response =
                    await request.get(

                        `${baseUrl}/v1/session/${sessionId}`,

                        {

                            headers: {

                                'X-Access-Key':
                                    MYMOTOR_ACCESS_KEY,

                                'Accept':
                                    'application/json'

                            }

                        }

                    );


                // ====================================================
                // GET HTTP STATUS
                // ====================================================

                const statusCode =
                    response.status();


                console.log(
                    `HTTP Status: ${statusCode}`
                );


                // ====================================================
                // HANDLE HTTP ERROR
                // ====================================================

                if (
                    !response.ok()
                ) {

                    console.log(
                        `❌ Failed: HTTP ${statusCode}`
                    );


                    failedSessions.push({

                        session_pid:
                            sessionId,

                        status_code:
                            statusCode,

                        error:
                            `HTTP ${statusCode}`

                    });


                    continue;

                }


                // ====================================================
                // PARSE API RESPONSE
                // ====================================================

                const responseBody =
                    await response.json();


                // ====================================================
                // CHECK API SUCCESS
                // ====================================================

                if (
                    responseBody.success !== true
                ) {

                    console.log(
                        '❌ API returned success=false'
                    );


                    failedSessions.push({

                        session_pid:
                            sessionId,

                        status_code:
                            statusCode,

                        error:
                            'API returned success=false'

                    });


                    continue;

                }


                // ====================================================
                // GET DATA
                // ====================================================

                const data =
                    responseBody.data;


                // ====================================================
                // CREATE SESSION RECORD
                // ====================================================

                const sessionRecord = {

                    session_pid:
                        data.session_pid ?? null,

                    transaction_id:
                        data.transaction_id ?? null,

                    status:
                        data.status ?? null,

                    energy_delivered_so_far:
                        data.energy_delivered_so_far ?? null,

                    energy_consumed:
                        data.energy_consumed ?? null,

                    elapsed_duration_in_mins:
                        data.elapsed_duration_in_mins ?? null,

                    start_time:
                        data.start_time ?? null,

                    end_time:
                        data.end_time ?? null,

                    final_cost:
                        data.final_cost ?? null,

                    location_pid:
                        data.location_pid ?? null,

                    location_name:
                        data.location_name ?? null,

                    charger_brand:
                        data.charger_brand ?? null,

                    user_pid:
                        data.user_pid ?? null,

                    price_in_kwh:
                        data.price_in_kwh ?? null,

                    units_requested_in_kwh:
        data.units_requested_in_kwh ?? null,

    estimated_cost:
        data.estimated_cost ?? null,

    initial_soc:
        data.initial_soc ?? null,

    current_soc:
        data.current_soc ?? null,

    stop_reason:
        data.stop_reason ?? null

                };


                // ====================================================
                // ADD TO SUCCESSFUL RESULTS
                // ====================================================

                sessionDetails.push(
                    sessionRecord
                );


                // ====================================================
                // PRINT SUCCESS
                // ====================================================

                console.log(
                    '✅ Session collected successfully'
                );

                console.log(
                    `Transaction ID: ${sessionRecord.transaction_id}`
                );

                console.log(
                    `Energy Delivered: ${sessionRecord.energy_delivered_so_far} kWh`
                );

                console.log(
                    `Final Cost: ₹${sessionRecord.final_cost}`
                );


            } catch (
                error
            ) {

                // ====================================================
                // HANDLE UNEXPECTED ERROR
                // ====================================================

                console.log(
                    `❌ Error while processing ${sessionId}`
                );

                console.log(
                    error.message
                );


                failedSessions.push({

                    session_pid:
                        sessionId,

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


        // ============================================================
        // CSV COLUMN HEADERS
        // ============================================================

        const csvHeaders = [

            'session_pid',

            'transaction_id',

            'status',

            'energy_delivered_so_far',

            'energy_consumed',

            'elapsed_duration_in_mins',

            'start_time',

            'end_time',

            'final_cost',

            'location_pid',

            'location_name',

            'charger_brand',

            'user_pid',

            'price_in_kwh',

            'units_requested_in_kwh',

    'estimated_cost',

    'initial_soc',

    'current_soc',

    'stop_reason'

        ];


        // ============================================================
        // CSV ESCAPE FUNCTION
        // ============================================================

        const escapeCsvValue =
            (value) => {

                // Handle null / undefined

                if (
                    value === null ||
                    value === undefined
                ) {

                    return '';

                }


                // Convert value to string

                const stringValue =
                    String(value);


                // Escape double quotes

                const escapedValue =
                    stringValue.replace(
                        /"/g,
                        '""'
                    );


                // Add quotes if required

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


        // ============================================================
        // CREATE CSV ROWS
        // ============================================================

        const csvRows = [];


        // ============================================================
        // ADD CSV HEADER
        // ============================================================

        csvRows.push(

            csvHeaders
                .map(
                    escapeCsvValue
                )
                .join(',')

        );


        // ============================================================
        // ADD SESSION DATA TO CSV
        // ============================================================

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


        // ============================================================
        // JOIN ALL CSV ROWS
        // ============================================================

        const csvContent =

            csvRows.join(
                '\n'
            );


        // ============================================================
        // WRITE CSV FILE
        // ============================================================

        fs.writeFileSync(

            csvOutputFile,

            csvContent,

            'utf-8'

        );


        // ============================================================
        // VERIFY CSV FILE
        // ============================================================

        if (
            fs.existsSync(
                csvOutputFile
            )
        ) {

            const csvFileStats =
                fs.statSync(
                    csvOutputFile
                );


            console.log(
                `✅ CSV created successfully: ${csvOutputFile}`
            );

            console.log(
                `CSV file size: ${csvFileStats.size} bytes`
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
            'MY MOTOR API COLLECTION COMPLETED'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `Total Session IDs      : ${sessionIds.length}`
        );

        console.log(
            `Successful API Calls  : ${sessionDetails.length}`
        );

        console.log(
            `Failed API Calls      : ${failedSessions.length}`
        );

        console.log(
            '------------------------------------------'
        );

        console.log(
            `JSON File              : ${jsonOutputFile}`
        );

        console.log(
            `CSV File               : ${csvOutputFile}`
        );

        console.log(
            `Failure File           : ${failureOutputFile}`
        );

        console.log(
            '=========================================='
        );


        // ============================================================
        // SHOW FAILED SESSION DETAILS
        // ============================================================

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

                        `${failedSession.session_pid} ` +

                        `| ${failedSession.error}`

                    );

                }

            );

        }


        // ============================================================
        // SHOW OUTPUT FILES
        // ============================================================

        console.log('');
        console.log(
            '=========================================='
        );

        console.log(
            'OUTPUT FILES'
        );

        console.log(
            '=========================================='
        );

        console.log(
            `1. ${jsonOutputFile}`
        );

        console.log(
            `2. ${csvOutputFile}`
        );

        console.log(
            `3. ${failureOutputFile}`
        );

        console.log(
            '=========================================='
        );

    }
);