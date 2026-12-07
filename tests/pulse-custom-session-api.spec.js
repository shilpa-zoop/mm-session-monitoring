import { test } from '@playwright/test';
import fs from 'fs';
import { requireEnv } from './helpers/env.js';

test(
    'Fetch Pulse session details using CMS transaction IDs',
    async ({ request }) => {

        // ============================================================
        // FILE PATHS
        // ============================================================

        const inputFile =
            'test-data/pulse-cms-transaction-ids-custom.json';

        const jsonOutputFile =
            'test-data/pulse-custom-session-details.json';

        const csvOutputFile =
            'test-data/pulse-custom-session-details.csv';

        const failureOutputFile =
            'test-data/pulse-custom-session-api-failures.csv';


        // ============================================================
        // PULSE API CONFIG
        // ============================================================

        const pulseBaseUrl =
            'https://zoop-api.pulseenergy.io';

        const apiPath =
            '/api/customer/charging_details';


        // ============================================================
        // PULSE API BEARER TOKEN
        // ============================================================

        // Put your actual token here.
        // Do not share the token.

        const PULSE_ACCESS_TOKEN =
            requireEnv('PULSE_ACCESS_TOKEN');


        // ============================================================
        // APP VARIANT
        // ============================================================

        const APP_VARIANT =
            'zoopext_z9hlvte78v20tva';


        // ============================================================
        // CHECK INPUT FILE
        // ============================================================

        if (
            !fs.existsSync(inputFile)
        ) {

            throw new Error(
                `Input file not found: ${inputFile}`
            );

        }


        // ============================================================
        // READ INPUT FILE
        // ============================================================

        const inputData =

            JSON.parse(

                fs.readFileSync(
                    inputFile,
                    'utf-8'
                )

            );


        // ============================================================
        // GET CMS TRANSACTION IDs
        // ============================================================

        const transactionIds =
            inputData.transaction_ids;


        if (
            !Array.isArray(transactionIds)
        ) {

            throw new Error(
                'transaction_ids must be an array'
            );

        }


        console.log('');
        console.log(
            '================================================'
        );

        console.log(
            'PULSE SESSION API COLLECTION'
        );

        console.log(
            '================================================'
        );

        console.log(
            `Date: ${inputData.date}`
        );

        console.log(
            `Total Pulse CMS IDs: ${transactionIds.length}`
        );


        // ============================================================
        // OUTPUT ARRAYS
        // ============================================================

        const pulseSessionDetails = [];

        const failedSessions = [];


        // ============================================================
        // PROCESS EVERY CMS TRANSACTION ID
        // ============================================================

        for (

            let i = 0;

            i < transactionIds.length;

            i++

        ) {

            const cmsTransactionId =
                transactionIds[i];


            console.log('');
            console.log(
                '------------------------------------------------'
            );

            console.log(
                `Processing ${i + 1}/${transactionIds.length}`
            );

            console.log(
                `CMS Transaction ID: ${cmsTransactionId}`
            );


            try {

                // ====================================================
                // BUILD API URL
                // ====================================================

                const apiUrl =

                    `${pulseBaseUrl}${apiPath}/${cmsTransactionId}`;


                console.log(
                    `Calling: ${apiUrl}`
                );


                // ====================================================
                // CALL PULSE API
                // ====================================================

                const response =

                    await request.get(

                        apiUrl,

                        {

                            headers: {

                                'App-Variant':
                                    APP_VARIANT,

                                'Authorization':
                                    `Bearer ${PULSE_ACCESS_TOKEN}`,

                                'Accept':
                                    'application/json'

                            }

                        }

                    );


                // ====================================================
                // HTTP STATUS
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
                        `❌ API failed: HTTP ${statusCode}`
                    );


                    failedSessions.push({

                        cms_transaction_id:
                            cmsTransactionId,

                        status_code:
                            statusCode,

                        error:
                            `HTTP ${statusCode}`

                    });


                    continue;

                }


                // ====================================================
                // PARSE RESPONSE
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
                        '❌ Pulse API returned success=false'
                    );


                    failedSessions.push({

                        cms_transaction_id:
                            cmsTransactionId,

                        status_code:
                            statusCode,

                        error:
                            'Pulse API returned success=false'

                    });


                    continue;

                }


                // ====================================================
                // GET SESSION DATA
                // ====================================================

                const data =
                    responseBody.data;


                if (
                    !data
                ) {

                    console.log(
                        '❌ Pulse API returned empty data'
                    );


                    failedSessions.push({

                        cms_transaction_id:
                            cmsTransactionId,

                        status_code:
                            statusCode,

                        error:
                            'Pulse API data is empty'

                    });


                    continue;

                }


                // ====================================================
                // CREATE SESSION RECORD
                // ====================================================

                const sessionRecord = {

                    // CMS transaction URL ID
                    cms_transaction_id:
                        cmsTransactionId,

                    // Pulse API session ID
                    id:
                        data.id ?? null,

                    energy_delivered:

                        data.energy_delivered !== undefined

                            ? Number(
                                data.energy_delivered
                            )

                            : null,

                    charging_duration:

                        data.charging_duration !== undefined

                            ? Number(
                                data.charging_duration
                            )

                            : null,

                    final_cost:

                        data.final_cost !== undefined

                            ? Number(
                                data.final_cost
                            )

                            : null

                };


                // ====================================================
                // STORE SUCCESSFUL RECORD
                // ====================================================

                pulseSessionDetails.push(
                    sessionRecord
                );


                // ====================================================
                // PRINT DETAILS
                // ====================================================

                console.log(
                    '✅ Pulse session collected'
                );

                console.log(
                    `CMS ID: ${sessionRecord.cms_transaction_id}`
                );

                console.log(
                    `Pulse ID: ${sessionRecord.id}`
                );

                console.log(
                    `Energy Delivered: ${sessionRecord.energy_delivered}`
                );

                console.log(
                    `Charging Duration: ${sessionRecord.charging_duration}`
                );

                console.log(
                    `Final Cost: ${sessionRecord.final_cost}`
                );


            } catch (
                error
            ) {

                console.log(
                    `❌ Error processing ${cmsTransactionId}`
                );

                console.log(
                    error.message
                );


                failedSessions.push({

                    cms_transaction_id:
                        cmsTransactionId,

                    status_code:
                        '',

                    error:
                        error.message

                });

            }

        }


        // ============================================================
        // SAVE JSON
        // ============================================================

        fs.writeFileSync(

            jsonOutputFile,

            JSON.stringify(

                pulseSessionDetails,

                null,

                2

            ),

            'utf-8'

        );


        console.log('');
        console.log(
            `✅ JSON created: ${jsonOutputFile}`
        );


        // ============================================================
        // CSV ESCAPE FUNCTION
        // ============================================================

        function escapeCsvValue(
            value
        ) {

            if (

                value === null ||

                value === undefined

            ) {

                return '';

            }


            const stringValue =
                String(value);


            if (

                stringValue.includes(',')

                ||

                stringValue.includes('"')

                ||

                stringValue.includes('\n')

                ||

                stringValue.includes('\r')

            ) {

                return (

                    '"' +

                    stringValue.replace(
                        /"/g,
                        '""'
                    ) +

                    '"'

                );

            }


            return stringValue;

        }


        // ============================================================
        // SUCCESS CSV
        // ============================================================

        const csvHeaders = [

            'cms_transaction_id',

            'id',

            'energy_delivered',

            'charging_duration',

            'final_cost'

        ];


        const csvRows = [

            csvHeaders.join(',')

        ];


        for (

            const session

            of pulseSessionDetails

        ) {

            const row =

                csvHeaders.map(

                    header =>

                        escapeCsvValue(
                            session[header]
                        )

                );


            csvRows.push(

                row.join(',')

            );

        }


        fs.writeFileSync(

            csvOutputFile,

            csvRows.join('\n'),

            'utf-8'

        );


        console.log(
            `✅ CSV created: ${csvOutputFile}`
        );


        // ============================================================
        // FAILURE CSV
        // ============================================================

        const failureHeaders = [

            'cms_transaction_id',

            'status_code',

            'error'

        ];


        const failureRows = [

            failureHeaders.join(',')

        ];


        for (

            const failure

            of failedSessions

        ) {

            const row =

                failureHeaders.map(

                    header =>

                        escapeCsvValue(
                            failure[header]
                        )

                );


            failureRows.push(

                row.join(',')

            );

        }


        fs.writeFileSync(

            failureOutputFile,

            failureRows.join('\n'),

            'utf-8'

        );


        console.log(
            `✅ Failure CSV created: ${failureOutputFile}`
        );


        // ============================================================
        // FINAL SUMMARY
        // ============================================================

        console.log('');
        console.log(
            '================================================'
        );

        console.log(
            'PULSE API COLLECTION COMPLETED'
        );

        console.log(
            '================================================'
        );

        console.log(
            `Total CMS IDs : ${transactionIds.length}`
        );

        console.log(
            `Successful    : ${pulseSessionDetails.length}`
        );

        console.log(
            `Failed        : ${failedSessions.length}`
        );

        console.log(
            '------------------------------------------------'
        );

        console.log(
            `JSON     : ${jsonOutputFile}`
        );

        console.log(
            `CSV      : ${csvOutputFile}`
        );

        console.log(
            `Failures : ${failureOutputFile}`
        );

        console.log(
            '================================================'
        );

    }

);