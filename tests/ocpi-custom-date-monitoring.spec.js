const { test } = require('@playwright/test');
const fs = require('fs');
const { parse } = require('csv-parse/sync');

// ============================================================
// OCPI SESSION MONITORING
//
// Reads (read-only, never modifies):
//   - test-data/ocpi-session-details.csv      (OCPI Hub side)
//   - test-data/mymotor-session-details.csv   (existing My Motor pipeline)
//
// An OCPI session is matched to its My Motor record by
// My Motor's own `transaction_id` field, which is identical
// to the OCPI Hub's "Client session ID" (confirmed by
// cross-checking a live session in both systems).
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


function clean(value) {

    if (value === null || value === undefined) {
        return '';
    }

    return String(value).trim();

}


function toNumber(value) {

    const cleaned = clean(value);

    if (cleaned === '') {
        return null;
    }

    const num = Number(cleaned);

    return Number.isNaN(num) ? null : num;

}


function escapeCsvValue(value) {

    if (value === null || value === undefined) {
        return '';
    }

    const stringValue = String(value);

    const escapedValue = stringValue.replace(/"/g, '""');

    if (
        escapedValue.includes(',') ||
        escapedValue.includes('"') ||
        escapedValue.includes('\n') ||
        escapedValue.includes('\r')
    ) {
        return `"${escapedValue}"`;
    }

    return escapedValue;

}


function writeCSV(filePath, headers, rows) {

    const csvRows = [
        headers.map(escapeCsvValue).join(',')
    ];

    for (const row of rows) {

        csvRows.push(
            headers.map(h => escapeCsvValue(row[h])).join(',')
        );

    }

    fs.writeFileSync(filePath, csvRows.join('\n'), 'utf-8');

}


// Final cost mismatch only when the difference is more than Rs 1
const COST_TOLERANCE = 1;

// "Missing in My Motor" only lists OCPI sessions that delivered more than this (kWh)
const MISSING_IN_MYMOTOR_MIN_KWH = 0.1;


test(
    'OCPI Session Monitoring (custom date)',
    async () => {

        console.log('');
        console.log(
            '=========================================='
        );
        console.log(
            'OCPI SESSION MONITORING'
        );
        console.log(
            '=========================================='
        );


        // ====================================================
        // FILE PATHS
        // ====================================================

        const ocpiFile =
            'test-data/ocpi-custom-session-details.csv';

        const myMotorFile =
            'test-data/custom date-mymotor-session-details.csv';


        // ====================================================
        // READ DATA
        // ====================================================

        const ocpiSessions =
            readCSV(ocpiFile);

        const myMotorSessions =
            readCSV(myMotorFile);


        console.log(
            `Total OCPI Sessions   : ${ocpiSessions.length}`
        );

        console.log(
            `Total My Motor Sessions (full dataset): ${myMotorSessions.length}`
        );


        // ====================================================
        // BUILD MY MOTOR LOOKUP (transaction_id -> record)
        // ====================================================

        const myMotorByTransactionId = new Map();

        for (const record of myMotorSessions) {

            const transactionId = clean(record.transaction_id);

            if (transactionId) {
                myMotorByTransactionId.set(transactionId, record);
            }

        }


        // ====================================================
        // BUILD "ANY SUCCESS SESSION" MAP BY USER
        // (status completed AND ED > 0 AND EC > 0 -- same
        // success definition used across the whole suite)
        // ====================================================

        const successUserPids = new Set();

        for (const record of myMotorSessions) {

            const status = clean(record.status).toLowerCase();
            const energyDelivered = toNumber(record.energy_delivered_so_far);
            const energyConsumed = toNumber(record.energy_consumed);

            if (
                status === 'completed' &&
                energyDelivered !== null &&
                energyConsumed !== null &&
                energyDelivered > 0 &&
                energyConsumed > 0
            ) {

                const userPid = clean(record.user_pid);

                if (userPid) {
                    successUserPids.add(userPid);
                }

            }

        }


        // ====================================================
        // JOIN OCPI SESSIONS TO MY MOTOR + CLASSIFY
        // ====================================================

        const joinedSessions = [];

        let unmatchedCount = 0;

        const missingInMyMotor = [];

        const uniqueUsers = new Set();

        const finalCostMismatches = [];

        // Completed-status sessions (ocpi.status === 'COMPLETED')
        let completedCount = 0;

        const completedUsers = new Set();

        // Within completed: energy_delivered_so_far <= 0 is treated as
        // a failed charge even though OCPI marked the session COMPLETED.
        let completedZeroEnergyCount = 0;

        const completedZeroEnergyUsers = new Set();

        const completedZeroEnergyDetails = [];

        let successSessionCount = 0;

        const completedSuccessDetails = [];

        // Error-status sessions (ocpi.status === 'FAILED')
        let errorStatusCount = 0;

        const errorStatusDetails = [];

        // Stopped-status sessions (ocpi.status === 'STOPPED') --
        // these are recon-pending sessions (charging was stopped,
        // but My Motor's billing recon hasn't run on them yet).
        let stoppedStatusCount = 0;

        const stoppedStatusUsers = new Set();

        const stoppedStatusDetails = [];

        const allSessionDetails = [];


        for (const ocpi of ocpiSessions) {

            const clientSessionId = clean(ocpi.client_session_id);

            const myMotorMatch =
                myMotorByTransactionId.get(clientSessionId) ?? null;

            const userPid =
                myMotorMatch ? clean(myMotorMatch.user_pid) : '';

            const energyDelivered =
                toNumber(ocpi.energy_delivered_so_far);

            const status =
                clean(ocpi.status).toUpperCase();


            if (!myMotorMatch) {

                unmatchedCount++;

                if (energyDelivered !== null && energyDelivered > MISSING_IN_MYMOTOR_MIN_KWH) missingInMyMotor.push({
                    client_session_id: clientSessionId,
                    party: clean(ocpi.party),
                    session_reference_id: clean(ocpi.session_reference_id),
                    status: clean(ocpi.status),
                    energy_delivered_so_far: ocpi.energy_delivered_so_far,
                    amount_with_tax: ocpi.amount_with_tax,
                    start_time: ocpi.start_time,
                    end_time: ocpi.end_time,
                    location_id: clean(ocpi.location_id)
                });

            } else {

                const myMotorFinalCost =
                    toNumber(myMotorMatch.final_cost);

                const ocpiFinalCost =
                    toNumber(ocpi.amount_with_tax);

                if (
                    myMotorFinalCost !== null &&
                    ocpiFinalCost !== null
                ) {

                    const costDifference =
                        Math.abs(myMotorFinalCost - ocpiFinalCost);

                    if (costDifference > COST_TOLERANCE) {

                        finalCostMismatches.push({
                            issue: 'My Motor Final Cost != OCPI Amount (incl. tax)',
                            client_session_id: clientSessionId,
                            party: clean(ocpi.party),
                            ocpi_status: clean(ocpi.status),
                            mymotor_session_pid: clean(myMotorMatch.session_pid),
                            mymotor_final_cost: myMotorFinalCost,
                            ocpi_amount_with_tax: ocpiFinalCost,
                            final_cost_difference: Number(costDifference.toFixed(2)),
                            user_pid: userPid || null,
                            start_time: ocpi.start_time,
                            end_time: ocpi.end_time
                        });

                    }

                }

            }

            if (userPid) {
                uniqueUsers.add(userPid);
            }


            const sessionDetailRow = {
                client_session_id: clientSessionId,
                party: clean(ocpi.party),
                session_reference_id: clean(ocpi.session_reference_id),
                status: clean(ocpi.status),
                energy_delivered_so_far: ocpi.energy_delivered_so_far,
                amount_with_tax: ocpi.amount_with_tax,
                start_time: ocpi.start_time,
                end_time: ocpi.end_time,
                location_id: clean(ocpi.location_id),
                dashboard_location_id: clean(ocpi.dashboard_location_id),
                remarks: clean(ocpi.remarks),
                user_pid: userPid || null,
                mymotor_session_pid: myMotorMatch ? clean(myMotorMatch.session_pid) : null,
                had_success_session: userPid && successUserPids.has(userPid) ? 'Yes' : 'No'
            };


            if (status === 'COMPLETED') {

                completedCount++;

                if (userPid) {
                    completedUsers.add(userPid);
                }


                const isZeroEnergy =
                    energyDelivered === null || energyDelivered <= 0;


                if (isZeroEnergy) {

                    completedZeroEnergyCount++;

                    if (userPid) {
                        completedZeroEnergyUsers.add(userPid);
                    }

                    completedZeroEnergyDetails.push(sessionDetailRow);

                } else {

                    successSessionCount++;

                    completedSuccessDetails.push(sessionDetailRow);

                }

            } else if (status === 'FAILED') {

                errorStatusCount++;

                errorStatusDetails.push(sessionDetailRow);

            } else if (status === 'STOPPED') {

                stoppedStatusCount++;

                if (userPid) {
                    stoppedStatusUsers.add(userPid);
                }

                stoppedStatusDetails.push(sessionDetailRow);

            }


            joinedSessions.push({
                client_session_id: clientSessionId,
                party: clean(ocpi.party),
                mymotor_session_pid: myMotorMatch ? clean(myMotorMatch.session_pid) : null,
                user_pid: userPid || null,
                status: clean(ocpi.status),
                energy_delivered_so_far: ocpi.energy_delivered_so_far,
                amount_with_tax: ocpi.amount_with_tax,
                start_time: ocpi.start_time,
                end_time: ocpi.end_time
            });

        }


        // ====================================================
        // RETRY SUCCESS, PER USER GROUP
        // ====================================================

        const completedZeroEnergyRetriedAndSucceeded =
            [...completedZeroEnergyUsers].filter(u => successUserPids.has(u));


        // ====================================================
        // SUMMARY
        // ====================================================

        const summary = {

            date: new Date().toISOString().split('T')[0],

            total_ocpi_sessions: ocpiSessions.length,

            ocpi_unique_users: uniqueUsers.size,

            completed_status_sessions: completedCount,

            completed_status_unique_users: completedUsers.size,

            success_sessions_ed_gt_0: successSessionCount,

            completed_zero_energy_sessions: completedZeroEnergyCount,

            completed_zero_energy_users: completedZeroEnergyUsers.size,

            completed_zero_energy_users_retried_and_succeeded: completedZeroEnergyRetriedAndSucceeded.length,

            error_status_sessions: errorStatusCount,

            stopped_status_sessions: stoppedStatusCount,

            stopped_status_unique_users: stoppedStatusUsers.size,

            missing_in_mymotor: missingInMyMotor.length,

            final_cost_mismatches: finalCostMismatches.length

        };


        // ====================================================
        // WRITE REPORTS
        // ====================================================

        if (!fs.existsSync('reports')) {
            fs.mkdirSync('reports', { recursive: true });
        }


        writeCSV(
            'reports/ocpi-custom-date-monitoring-summary.csv',
            Object.keys(summary),
            [summary]
        );


        writeCSV(
            'reports/ocpi-custom-date-session-details.csv',
            [
                'client_session_id',
                'party',
                'mymotor_session_pid',
                'user_pid',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time'
            ],
            joinedSessions
        );


        writeCSV(
            'reports/ocpi-custom-date-completed-sessions.csv',
            [
                'client_session_id',
                'party',
                'session_reference_id',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time',
                'location_id',
                'user_pid',
                'mymotor_session_pid',
                'had_success_session'
            ],
            completedSuccessDetails
        );


        writeCSV(
            'reports/ocpi-custom-date-zero-energy-sessions.csv',
            [
                'client_session_id',
                'party',
                'session_reference_id',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time',
                'dashboard_location_id',
                'remarks',
                'location_id',
                'user_pid',
                'mymotor_session_pid',
                'had_success_session'
            ],
            completedZeroEnergyDetails
        );


        writeCSV(
            'reports/ocpi-custom-date-error-status-sessions.csv',
            [
                'client_session_id',
                'party',
                'session_reference_id',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time',
                'dashboard_location_id',
                'remarks',
                'location_id',
                'user_pid',
                'mymotor_session_pid',
                'had_success_session'
            ],
            errorStatusDetails
        );


        writeCSV(
            'reports/ocpi-custom-date-stopped-sessions.csv',
            [
                'client_session_id',
                'party',
                'session_reference_id',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time',
                'location_id',
                'user_pid',
                'mymotor_session_pid',
                'had_success_session'
            ],
            stoppedStatusDetails
        );


        writeCSV(
            'reports/ocpi-custom-date-missing-in-mymotor.csv',
            [
                'client_session_id',
                'party',
                'session_reference_id',
                'status',
                'energy_delivered_so_far',
                'amount_with_tax',
                'start_time',
                'end_time',
                'location_id'
            ],
            missingInMyMotor
        );


        writeCSV(
            'reports/ocpi-custom-date-final-cost-mismatch.csv',
            [
                'issue',
                'client_session_id',
                'party',
                'ocpi_status',
                'mymotor_session_pid',
                'mymotor_final_cost',
                'ocpi_amount_with_tax',
                'final_cost_difference',
                'user_pid',
                'start_time',
                'end_time'
            ],
            finalCostMismatches
        );


        // ====================================================
        // FINAL CONSOLE SUMMARY
        // ====================================================

        console.log('');
        console.log(
            '=========================================='
        );
        console.log(
            'OCPI MONITORING SUMMARY'
        );
        console.log(
            '=========================================='
        );
        console.log(
            `Total OCPI Sessions                              : ${summary.total_ocpi_sessions}`
        );
        console.log(
            `OCPI Unique Users                                 : ${summary.ocpi_unique_users}`
        );
        console.log(
            '------------------------------------------'
        );
        console.log(
            `Completed Status Sessions                        : ${summary.completed_status_sessions}`
        );
        console.log(
            `Completed Status Unique Users                     : ${summary.completed_status_unique_users}`
        );
        console.log(
            `  Success Sessions (ED > 0)                       : ${summary.success_sessions_ed_gt_0}`
        );
        console.log(
            `  Completed But Zero Energy (treated as failed)   : ${summary.completed_zero_energy_sessions}`
        );
        console.log(
            `  Completed-Zero-Energy Users                     : ${summary.completed_zero_energy_users}`
        );
        console.log(
            `  Completed-Zero-Energy Users Retried & Succeeded : ${summary.completed_zero_energy_users_retried_and_succeeded}`
        );
        console.log(
            '------------------------------------------'
        );
        console.log(
            `Error Status Sessions (status = FAILED)          : ${summary.error_status_sessions}`
        );
        console.log(
            '------------------------------------------'
        );
        console.log(
            `Stopped Status Sessions (recon pending)           : ${summary.stopped_status_sessions}`
        );
        console.log(
            `Stopped Status Unique Users                       : ${summary.stopped_status_unique_users}`
        );
        console.log(
            '------------------------------------------'
        );
        console.log(
            `Missing in My Motor (present in OCPI only)        : ${summary.missing_in_mymotor}`
        );
        console.log(
            `Final Cost Mismatches (My Motor != OCPI)          : ${summary.final_cost_mismatches}`
        );
        console.log(
            '=========================================='
        );
        console.log(
            'Output Files:'
        );
        console.log(
            '  reports/ocpi-custom-date-monitoring-summary.csv'
        );
        console.log(
            '  reports/ocpi-custom-date-session-details.csv'
        );
        console.log(
            '  reports/ocpi-custom-date-completed-sessions.csv (completed, ED>0)'
        );
        console.log(
            '  reports/ocpi-custom-date-zero-energy-sessions.csv (completed, ED<=0)'
        );
        console.log(
            '  reports/ocpi-custom-date-error-status-sessions.csv (status = FAILED)'
        );
        console.log(
            '  reports/ocpi-custom-date-stopped-sessions.csv (status = STOPPED, recon pending)'
        );
        console.log(
            '  reports/ocpi-custom-date-missing-in-mymotor.csv'
        );
        console.log(
            '  reports/ocpi-custom-date-final-cost-mismatch.csv'
        );
        console.log(
            '=========================================='
        );

    }
);
