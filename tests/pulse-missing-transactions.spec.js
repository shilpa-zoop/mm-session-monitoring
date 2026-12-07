const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

test.use({
    storageState: 'playwright/.auth/pulse-user.json'
});

test('Fetch Pulse missing transaction details', async ({ page }) => {

    // ============================================================
    // FILE PATHS
    // ============================================================

    // Missing Pulse IDs are read directly from the diagnostics
    // report produced by session-monitoring.spec.js (or its
    // custom-date twin, which writes the same file) instead of a
    // manually maintained JSON file. This is the "PULSE_MISSING_IN_MY_MOTOR"
    // rows -- Pulse has a transaction that My Motor never recorded.

    const inputFile = path.join(
        process.cwd(),
        'reports/session-match-diagnostics.csv'
    );

    const outputDir = path.join(
        process.cwd(),
        'test-data/pulse-missing-transactions'
    );

    const outputFile = path.join(
        outputDir,
        'pulse-missing-transaction-details.csv'
    );

    // ============================================================
    // READ MISSING PULSE IDs FROM DIAGNOSTICS REPORT
    // ============================================================

    if (!fs.existsSync(inputFile)) {
        throw new Error(
            `Input file not found: ${inputFile}. ` +
            'Run session-monitoring.spec.js (or session-monitoring-custom-date.spec.js) first.'
        );
    }

    const diagnosticsRows = parse(
        fs.readFileSync(inputFile, 'utf8'),
        {
            columns: true,
            skip_empty_lines: true,
            bom: true,
            relax_column_count: true
        }
    );

    const transactionIds = [
        ...new Set(
            diagnosticsRows
                .filter(
                    row =>
                        row.match_status === 'PULSE_MISSING_IN_MY_MOTOR'
                )
                .map(row => row.pulse_id)
                .filter(Boolean)
        )
    ];

    console.log('\n==============================================');
    console.log('PULSE MISSING TRANSACTION DETAILS');
    console.log('==============================================');
    console.log(`Total Pulse IDs: ${transactionIds.length}`);

    if (transactionIds.length === 0) {
        throw new Error('No Pulse transaction IDs found');
    }

    // ============================================================
    // CREATE OUTPUT DIRECTORY
    // ============================================================

    fs.mkdirSync(outputDir, {
        recursive: true
    });

    const results = [];

    // ============================================================
    // PROCESS EACH PULSE ID
    // ============================================================

    for (let i = 0; i < transactionIds.length; i++) {

        const pulseId = transactionIds[i];

        const url =
            `https://console.pulseenergy.io/charge-txn/${pulseId}`;

        console.log('\n----------------------------------------------');
        console.log(`Processing ${i + 1}/${transactionIds.length}`);
        console.log(`Pulse URL ID: ${pulseId}`);
        console.log(`Opening: ${url}`);

        // --------------------------------------------------------
        // Default row
        // Every field is optional.
        // --------------------------------------------------------

        const result = {
            pulse_url_id: pulseId,
            url: url,

            transaction_id: '',
            bill_id: '',
            connector: '',
            status: '',
            energy_delivered: '',
            billed_amount: '',
            charging_duration: '',
            stop_reason: '',
            meter_start: '',
            meter_stop: '',
            started_at: '',
            started_by: '',
            stopped_at: '',
            stopped_by: '',
            charge_point: '',
            created_on: '',
            charging_source: '',
            target_units: '',
            error: ''
        };

        try {

            // ----------------------------------------------------
            // OPEN PULSE TRANSACTION
            // ----------------------------------------------------

            await page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: 30000
            });

            await page.waitForTimeout(1000);

            // ----------------------------------------------------
            // GET PAGE TEXT
            // ----------------------------------------------------

            const pageText = await page.locator('body').innerText();

            const lines = pageText
                .split('\n')
                .map(line => line.trim())
                .filter(Boolean);

            // ----------------------------------------------------
            // HELPER
            //
            // If field exists -> return value
            // If field doesn't exist -> return ''
            // ----------------------------------------------------

            function extractValue(label) {

                const index = lines.findIndex(
                    line =>
                        line.toLowerCase() === label.toLowerCase()
                );

                if (index === -1) {
                    return '';
                }

                // Look for the next non-empty line.
                if (lines[index + 1]) {
                    return lines[index + 1];
                }

                return '';
            }

            // ----------------------------------------------------
            // EXTRACT ALL AVAILABLE VALUES
            // ----------------------------------------------------

            result.transaction_id =
                extractValue('Transaction Id');

            result.bill_id =
                extractValue('Bill Id');

            result.connector =
                extractValue('Connector (Connector Id)');

            result.status =
                extractValue('Status');

            result.energy_delivered =
                extractValue('Energy Delivered');

            result.billed_amount =
                extractValue('Billed Amount');

            result.charging_duration =
                extractValue('Charging Duration');

            result.stop_reason =
                extractValue('Stop reason by charger');

            result.meter_start =
                extractValue('Meter Start');

            result.meter_stop =
                extractValue('Meter Stop');

            result.started_at =
                extractValue('Started At');

            result.started_by =
                extractValue('Started By');

            result.stopped_at =
                extractValue('Stopped At');

            result.stopped_by =
                extractValue('Stopped By');

            result.charge_point =
                extractValue('Charge Point');

            result.created_on =
                extractValue('Created On');

            result.charging_source =
                extractValue('Charging Source');

            result.target_units =
                extractValue('Target Units');

            // ----------------------------------------------------
            // LOG RESULTS
            // ----------------------------------------------------

            console.log('✓ Transaction processed');

            console.log(
                `  Transaction ID : ${result.transaction_id || '-'}`
            );

            console.log(
                `  Charge Point   : ${result.charge_point || '-'}`
            );

            console.log(
                `  Created On     : ${result.created_on || '-'}`
            );

            console.log(
                `  Started At     : ${result.started_at || '-'}`
            );

            console.log(
                `  Status         : ${result.status || '-'}`
            );

            console.log(
                `  Energy         : ${result.energy_delivered || '-'}`
            );

        } catch (error) {

            // ----------------------------------------------------
            // IMPORTANT:
            // Do NOT discard the transaction.
            //
            // Store whatever was collected and put error
            // in the error column.
            // ----------------------------------------------------

            result.error = error.message;

            console.log(
                `⚠️ Error while processing ${pulseId}:`
            );

            console.log(error.message);
        }

        // --------------------------------------------------------
        // ALWAYS ADD ROW
        // --------------------------------------------------------

        results.push(result);
    }

    // ============================================================
    // CSV ESCAPE HELPER
    // ============================================================

    function escapeCSV(value) {

        if (
            value === null ||
            value === undefined
        ) {
            return '';
        }

        value = String(value);

        // Escape double quotes
        value = value.replace(/"/g, '""');

        // Wrap values containing comma/newline/quote
        if (
            value.includes(',') ||
            value.includes('\n') ||
            value.includes('"')
        ) {
            return `"${value}"`;
        }

        return value;
    }

    // ============================================================
    // CSV COLUMNS
    // ============================================================

    const columns = [
        'pulse_url_id',
        'url',

        'transaction_id',
        'bill_id',

        'connector',
        'status',

        'energy_delivered',
        'billed_amount',
        'charging_duration',

        'stop_reason',

        'meter_start',
        'meter_stop',

        'started_at',
        'started_by',

        'stopped_at',
        'stopped_by',

        'charge_point',
        'created_on',

        'charging_source',
        'target_units',

        'error'
    ];

    // ============================================================
    // CREATE CSV
    // ============================================================

    const csvHeader = columns.join(',');

    const csvRows = results.map(row => {

        return columns
            .map(column => escapeCSV(row[column]))
            .join(',');
    });

    const csvContent =
        csvHeader + '\n' +
        csvRows.join('\n');

    // ============================================================
    // WRITE CSV
    // ============================================================

    fs.writeFileSync(
        outputFile,
        csvContent,
        'utf8'
    );

    // ============================================================
    // SUMMARY
    // ============================================================

    const successful = results.filter(
        row => !row.error
    ).length;

    const failed = results.filter(
        row => row.error
    ).length;

    console.log('\n==============================================');
    console.log('PULSE COLLECTION COMPLETED');
    console.log('==============================================');

    console.log(
        `Total Pulse IDs : ${transactionIds.length}`
    );

    console.log(
        `Processed        : ${successful}`
    );

    console.log(
        `With errors      : ${failed}`
    );

    console.log('\nCSV created:');
    console.log(outputFile);
});