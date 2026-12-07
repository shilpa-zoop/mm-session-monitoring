const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

// ============================================================
// FILE PATHS
// ============================================================

const MYMOTOR_FILE = path.join(
    __dirname,
    '../test-data/custom date-mymotor-session-details.csv'
);

const REPORT_DIR = path.join(
    __dirname,
    '../reports'
);


// ============================================================
// READ CSV
// ============================================================

function readCSV(filePath) {

    if (!fs.existsSync(filePath)) {
        throw new Error(
            `File not found: ${filePath}`
        );
    }

    const content = fs.readFileSync(
        filePath,
        'utf8'
    );

    return parse(content, {
        columns: true,
        skip_empty_lines: true,
        bom: true,
        relax_column_count: true
    });
}


// ============================================================
// NUMBER HELPER
// ============================================================

function toNumber(value) {

    if (
        value === undefined ||
        value === null ||
        String(value).trim() === ''
    ) {
        return null;
    }

    const number = Number(
        String(value)
            .replace(/₹/g, '')
            .replace(/,/g, '')
            .trim()
    );

    return Number.isNaN(number)
        ? null
        : number;
}


// ============================================================
// STRING HELPER
// ============================================================

function clean(value) {

    if (
        value === undefined ||
        value === null
    ) {
        return '';
    }

    return String(value).trim();
}


// ============================================================
// WRITE CSV
// ============================================================

function writeCSV(
    fileName,
    data
) {

    if (!fs.existsSync(REPORT_DIR)) {

        fs.mkdirSync(
            REPORT_DIR,
            {
                recursive: true
            }
        );
    }

    const filePath = path.join(
        REPORT_DIR,
        fileName
    );


    if (
        !data ||
        data.length === 0
    ) {

        fs.writeFileSync(
            filePath,
            'No anomalies found\n'
        );

        console.log(
            `Report created: ${filePath}`
        );

        return;
    }


    const headers = [
        ...new Set(
            data.flatMap(
                row => Object.keys(row)
            )
        )
    ];


    function escapeCSV(value) {

        if (
            value === undefined ||
            value === null
        ) {
            return '';
        }

        const stringValue =
            String(value);

        if (
            stringValue.includes(',') ||
            stringValue.includes('"') ||
            stringValue.includes('\n')
        ) {

            return `"${stringValue.replace(
                /"/g,
                '""'
            )}"`;
        }

        return stringValue;
    }


    const rows = [];

    rows.push(
        headers.join(',')
    );

    for (
        const row
        of data
    ) {

        rows.push(
            headers
                .map(
                    header =>
                        escapeCSV(
                            row[header]
                        )
                )
                .join(',')
        );
    }


    fs.writeFileSync(
        filePath,
        rows.join('\n')
    );


    console.log(
        `Report created: ${filePath}`
    );
}


// ============================================================
// BUILD FLAGGED SESSION ROW
// ============================================================

function createFlaggedRow(
    issue,
    session,
    initialSoc,
    currentSoc
) {

    return {

        issue:
            issue,

        session_pid:
            clean(session.session_pid),

        transaction_id:
            clean(session.transaction_id),

        energy_delivered_so_far:
            toNumber(session.energy_delivered_so_far),

        energy_consumed:
            toNumber(session.energy_consumed),

        elapsed_duration_in_mins:
            toNumber(session.elapsed_duration_in_mins),

        final_cost:
            toNumber(session.final_cost),

        initial_soc:
            initialSoc,

        current_soc:
            currentSoc,

        soc_difference:
            Number(
                (currentSoc - initialSoc).toFixed(2)
            ),

        start_time:
            clean(session.start_time),

        end_time:
            clean(session.end_time),

        location_pid:
            clean(session.location_pid),

        location_name:
            clean(session.location_name),

        charger_brand:
            clean(session.charger_brand),

        user_pid:
            clean(session.user_pid),

        price_in_kwh:
            toNumber(session.price_in_kwh),

        units_requested_in_kwh:
            toNumber(session.units_requested_in_kwh),

        estimated_cost:
            toNumber(session.estimated_cost)

    };
}


test(
    'Flag My Motor sessions where SOC increased but final cost is 0 (custom date)',
    async () => {

        // ====================================================
        // READ MY MOTOR SESSION DETAILS
        // ====================================================

        const sessions =
            readCSV(MYMOTOR_FILE);

        console.log('');
        console.log(
            '================================================'
        );

        console.log(
            'MY MOTOR SOC vs FINAL COST ANOMALY CHECK (CUSTOM DATE)'
        );

        console.log(
            '================================================'
        );

        console.log(
            `Total My Motor Sessions: ${sessions.length}`
        );


        // ====================================================
        // RESULT ARRAYS
        // ====================================================

        const zeroEnergyZeroCost = [];

        const withEnergyZeroCost = [];

        const withDurationZeroCost = [];


        // ====================================================
        // CHECK EVERY SESSION
        // ====================================================

        for (
            const session
            of sessions
        ) {

            const initialSoc =
                toNumber(session.initial_soc);

            const currentSoc =
                toNumber(session.current_soc);

            const energyDelivered =
                toNumber(session.energy_delivered_so_far);

            const elapsedDuration =
                toNumber(session.elapsed_duration_in_mins);

            const finalCost =
                toNumber(session.final_cost);


            const socIncreased =
                initialSoc !== null &&
                currentSoc !== null &&
                currentSoc > initialSoc;

            const finalCostIsZero =
                finalCost === 0;


            if (
                !socIncreased ||
                !finalCostIsZero
            ) {
                continue;
            }


            // ================================================
            // BUCKET 1: ENERGY DELIVERED SO FAR IS 0
            // ================================================

            if (
                energyDelivered === 0
            ) {

                zeroEnergyZeroCost.push(
                    createFlaggedRow(
                        'SOC increased but Energy Delivered = 0 and Final Cost = 0',
                        session,
                        initialSoc,
                        currentSoc
                    )
                );
            }


            // ================================================
            // BUCKET 2: ENERGY DELIVERED SO FAR >= 1
            // ================================================

            if (
                energyDelivered !== null &&
                energyDelivered >= 1
            ) {

                withEnergyZeroCost.push(
                    createFlaggedRow(
                        'SOC increased but Energy Delivered >= 1 and Final Cost = 0',
                        session,
                        initialSoc,
                        currentSoc
                    )
                );
            }


            // ================================================
            // BUCKET 3: ELAPSED DURATION >= 1 MINUTE
            // ================================================

            if (
                elapsedDuration !== null &&
                elapsedDuration >= 1
            ) {

                withDurationZeroCost.push(
                    createFlaggedRow(
                        'SOC increased but Elapsed Duration >= 1 min and Final Cost = 0',
                        session,
                        initialSoc,
                        currentSoc
                    )
                );
            }
        }


        // ====================================================
        // WRITE REPORTS
        // ====================================================

        writeCSV(
            'custom-date-soc-increased-zero-energy-zero-cost.csv',
            zeroEnergyZeroCost
        );

        writeCSV(
            'custom-date-soc-increased-with-energy-zero-cost.csv',
            withEnergyZeroCost
        );

        writeCSV(
            'custom-date-soc-increased-with-duration-zero-cost.csv',
            withDurationZeroCost
        );


        // ====================================================
        // SUMMARY
        // ====================================================

        console.log('');
        console.log(
            `Bucket 1 (energy = 0)      : ${zeroEnergyZeroCost.length}`
        );

        console.log(
            `Bucket 2 (energy >= 1)     : ${withEnergyZeroCost.length}`
        );

        console.log(
            `Bucket 3 (duration >= 1)   : ${withDurationZeroCost.length}`
        );

        console.log(
            '================================================'
        );

    }
);
