const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// ============================================================
// COMBINED DAILY EV SESSION MONITORING REPORT
//
// Merges My Motor, OCPI Hub, and Pulse Energy daily stats into
// ONE report (previously these lived in three separate console
// reports -- session-monitoring.spec.js, ocpi-session-monitoring
// .spec.js, and pulse's own flow). Reads directly from the raw
// test-data/*.json files already produced by the existing
// collection specs -- it does not re-scrape anything and does
// not change those existing specs' own reports.
//
// Join keys (all confirmed live elsewhere in this suite):
//   My Motor transaction_id  == Pulse id / cms_transaction_id
//   My Motor transaction_id  == OCPI client_session_id
// ============================================================

const MYMOTOR_FILE = path.join(__dirname, '../test-data/mymotor-session-details.json');
const OCPI_FILE = path.join(__dirname, '../test-data/ocpi-session-details.json');
const PULSE_FILE = path.join(__dirname, '../test-data/pulse-session-details.json');
const REPORT_DIR = path.join(__dirname, '../reports');

// Final cost mismatch only when the difference is more than Rs 1
const COST_TOLERANCE = 1;

// "Missing in My Motor" only lists OCPI sessions that delivered more than this (kWh)
const MISSING_IN_MYMOTOR_MIN_KWH = 0.1;

// Only flag "energy delivered > requested" when the excess is
// more than 1 kWh -- small overshoots are normal rounding, not
// a real anomaly worth reporting.
const ENERGY_EXCESS_THRESHOLD_KWH = 1;


// Finds the CPO (party) with the highest count within a list of
// OCPI session rows, e.g. "IOC (7)".

function topCpoByCount(sessions) {

    const counts = new Map();

    for (const session of sessions) {

        const party = clean(session.party) || 'UNKNOWN';

        counts.set(party, (counts.get(party) || 0) + 1);

    }

    let topParty = '';
    let topCount = 0;

    for (const [party, count] of counts) {

        if (count > topCount) {
            topParty = party;
            topCount = count;
        }

    }

    return topCount > 0 ? `${topParty} (${topCount})` : '—';

}


function readJSON(filePath) {

    if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
    }

    return JSON.parse(fs.readFileSync(filePath, 'utf8'));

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

    const num = Number(cleaned.replace(/₹/g, '').replace(/,/g, ''));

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


function writeCSV(fileName, rows) {

    if (!fs.existsSync(REPORT_DIR)) {
        fs.mkdirSync(REPORT_DIR, { recursive: true });
    }

    if (rows.length === 0) {
        return;
    }

    const headers = Object.keys(rows[0]);

    const csvRows = [
        headers.map(escapeCsvValue).join(','),
        ...rows.map(row => headers.map(h => escapeCsvValue(row[h])).join(','))
    ];

    fs.writeFileSync(
        path.join(REPORT_DIR, fileName),
        csvRows.join('\n'),
        'utf-8'
    );

}


test(
    'Combined Daily EV Session Monitoring Report',
    async () => {

        const myMotorSessions = readJSON(MYMOTOR_FILE);
        const ocpiSessions = readJSON(OCPI_FILE);
        const pulseSessions = readJSON(PULSE_FILE);


        // ====================================================
        // LOOKUPS
        // ====================================================

        const myMotorByTransactionId = new Map();

        for (const record of myMotorSessions) {

            const transactionId = clean(record.transaction_id);

            if (transactionId) {
                myMotorByTransactionId.set(transactionId, record);
            }

        }

        const pulseByTransactionId = new Map();

        for (const record of pulseSessions) {

            const key = clean(record.cms_transaction_id || record.id);

            if (key) {
                pulseByTransactionId.set(key, record);
            }

        }


        // ====================================================
        // "ANY SUCCESS SESSION" PER USER (MY MOTOR SIDE) --
        // the single source of truth for "did this user ever
        // succeed", reused when checking OCPI/Pulse retries.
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
        // MY MOTOR BLOCK
        // ====================================================

        const myMotorSuccessSessions = [];
        const myMotorZeroEnergySessions = [];
        const energyGreaterThanRequested = [];
        const myMotorFinalCostMismatchVsPulse = [];
        const pulsePendingReconciliation = [];

        const zeroEnergyUserMap = new Map();

        for (const myMotor of myMotorSessions) {

            const status = clean(myMotor.status).toLowerCase();
            const userPid = clean(myMotor.user_pid);
            const energyDelivered = toNumber(myMotor.energy_delivered_so_far);
            const energyConsumed = toNumber(myMotor.energy_consumed);
            const requestedEnergy = toNumber(myMotor.units_requested_in_kwh);
            const myMotorFinalCost = toNumber(myMotor.final_cost);

            if (
                status === 'completed' &&
                energyDelivered !== null &&
                energyConsumed !== null &&
                energyDelivered > 0 &&
                energyConsumed > 0
            ) {

                myMotorSuccessSessions.push(myMotor);

            }

            if (energyDelivered === 0 || energyConsumed === 0) {

                myMotorZeroEnergySessions.push(myMotor);

                if (userPid) {

                    if (!zeroEnergyUserMap.has(userPid)) {
                        zeroEnergyUserMap.set(userPid, []);
                    }

                    zeroEnergyUserMap.get(userPid).push(myMotor);

                }

            }

            if (
                energyDelivered !== null &&
                requestedEnergy !== null &&
                (energyDelivered - requestedEnergy) > ENERGY_EXCESS_THRESHOLD_KWH
            ) {

                energyGreaterThanRequested.push({
                    transaction_id: clean(myMotor.transaction_id),
                    session_pid: clean(myMotor.session_pid),
                    user_pid: userPid,
                    energy_delivered_so_far: energyDelivered,
                    units_requested_in_kwh: requestedEnergy,
                    excess_kwh: Number((energyDelivered - requestedEnergy).toFixed(3))
                });

            }


            // ------------------------------------------------
            // MY MOTOR vs PULSE -- final cost + pending recon
            // (matched sessions only)
            // ------------------------------------------------

            const transactionId = clean(myMotor.transaction_id);
            const pulse = pulseByTransactionId.get(transactionId);

            if (pulse) {

                const pulseFinalCost = toNumber(pulse.final_cost);
                const pulseEnergyDelivered = toNumber(pulse.energy_delivered);

                const isPendingReconciliation =
                    pulseEnergyDelivered !== null &&
                    pulseEnergyDelivered > 0 &&
                    energyDelivered === 0;

                if (isPendingReconciliation) {

                    pulsePendingReconciliation.push({
                        transaction_id: transactionId,
                        session_pid: clean(myMotor.session_pid),
                        pulse_id: clean(pulse.id || pulse.cms_transaction_id),
                        pulse_energy_delivered: pulseEnergyDelivered,
                        mymotor_energy_delivered_so_far: energyDelivered
                    });

                } else if (myMotorFinalCost !== null && pulseFinalCost !== null) {

                    const difference = Math.abs(myMotorFinalCost - pulseFinalCost);

                    if (difference > COST_TOLERANCE) {

                        myMotorFinalCostMismatchVsPulse.push({
                            transaction_id: transactionId,
                            session_pid: clean(myMotor.session_pid),
                            user_pid: userPid,
                            mymotor_final_cost: myMotorFinalCost,
                            pulse_final_cost: pulseFinalCost,
                            difference: Number(difference.toFixed(2))
                        });

                    }

                }

            }

        }

        const uniqueMyMotorSuccessUsers = new Set(
            myMotorSuccessSessions.map(s => clean(s.user_pid)).filter(Boolean)
        ).size;

        const zeroEnergyUsersRetriedAndSucceeded =
            [...zeroEnergyUserMap.keys()].filter(u => successUserPids.has(u));


        // ====================================================
        // OCPI BLOCK
        // (same classification already used in
        // ocpi-session-monitoring.spec.js -- kept identical so
        // the two reports never disagree)
        // ====================================================

        const ocpiCompletedSuccess = [];
        const ocpiCompletedZeroEnergy = [];
        const ocpiFailed = [];
        const ocpiStopped = [];
        const ocpiMissingInMyMotor = [];
        const ocpiFinalCostMismatch = [];

        const ocpiCompletedZeroEnergyUsers = new Set();
        const ocpiSuccessUsers = new Set();

        for (const ocpi of ocpiSessions) {

            const clientSessionId = clean(ocpi.client_session_id);
            const myMotorMatch = myMotorByTransactionId.get(clientSessionId) ?? null;
            const userPid = myMotorMatch ? clean(myMotorMatch.user_pid) : '';
            const energyDelivered = toNumber(ocpi.energy_delivered_so_far);
            const status = clean(ocpi.status).toUpperCase();

            if (!myMotorMatch) {

                if (energyDelivered !== null && energyDelivered > MISSING_IN_MYMOTOR_MIN_KWH) ocpiMissingInMyMotor.push({
                    client_session_id: clientSessionId,
                    party: clean(ocpi.party),
                    status: clean(ocpi.status),
                    start_time: ocpi.start_time
                });

            } else {

                const myMotorFinalCost = toNumber(myMotorMatch.final_cost);
                const ocpiFinalCost = toNumber(ocpi.amount_with_tax);

                if (myMotorFinalCost !== null && ocpiFinalCost !== null) {

                    const costDifference = Math.abs(myMotorFinalCost - ocpiFinalCost);

                    if (costDifference > COST_TOLERANCE) {

                        ocpiFinalCostMismatch.push({
                            client_session_id: clientSessionId,
                            party: clean(ocpi.party),
                            mymotor_final_cost: myMotorFinalCost,
                            ocpi_amount_with_tax: ocpiFinalCost,
                            difference: Number(costDifference.toFixed(2))
                        });

                    }

                }

            }

            if (status === 'COMPLETED') {

                const isZeroEnergy = energyDelivered === null || energyDelivered <= 0;

                if (isZeroEnergy) {

                    ocpiCompletedZeroEnergy.push(ocpi);

                    if (userPid) {
                        ocpiCompletedZeroEnergyUsers.add(userPid);
                    }

                } else {

                    ocpiCompletedSuccess.push(ocpi);

                    if (userPid) {
                        ocpiSuccessUsers.add(userPid);
                    }

                }

            } else if (status === 'FAILED') {

                ocpiFailed.push(ocpi);

            } else if (status === 'STOPPED') {

                ocpiStopped.push(ocpi);

            }

        }

        const ocpiZeroEnergyUsersRetriedAndSucceeded =
            [...ocpiCompletedZeroEnergyUsers].filter(u => successUserPids.has(u));


        // ====================================================
        // PULSE BLOCK
        //
        // Pulse has no status field -- success/zero-energy is
        // judged purely on energy_delivered, same threshold as
        // everywhere else in this suite (> 0 = success).
        // ====================================================

        const pulseSuccessSessions = [];
        const pulseZeroEnergySessions = [];
        const pulseZeroEnergyUsers = new Set();
        const pulseSuccessUsers = new Set();

        for (const pulse of pulseSessions) {

            const key = clean(pulse.cms_transaction_id || pulse.id);
            const myMotorMatch = myMotorByTransactionId.get(key) ?? null;
            const userPid = myMotorMatch ? clean(myMotorMatch.user_pid) : '';
            const energyDelivered = toNumber(pulse.energy_delivered);

            if (energyDelivered !== null && energyDelivered > 0) {

                pulseSuccessSessions.push(pulse);

                if (userPid) {
                    pulseSuccessUsers.add(userPid);
                }

            } else {

                pulseZeroEnergySessions.push(pulse);

                if (userPid) {
                    pulseZeroEnergyUsers.add(userPid);
                }

            }

        }

        const pulseZeroEnergyUsersRetriedAndSucceeded =
            [...pulseZeroEnergyUsers].filter(u => successUserPids.has(u));


        // ====================================================
        // SUMMARY
        // ====================================================

        const summary = {

            date: new Date().toISOString().split('T')[0],

            // -- My Motor --
            total_mymotor_sessions: myMotorSessions.length,
            mymotor_success_sessions: myMotorSuccessSessions.length,
            mymotor_unique_success_users: uniqueMyMotorSuccessUsers,
            mymotor_zero_energy_sessions: myMotorZeroEnergySessions.length,
            mymotor_users_with_zero_energy: zeroEnergyUserMap.size,
            mymotor_zero_energy_users_retried_and_succeeded: zeroEnergyUsersRetriedAndSucceeded.length,
            energy_delivered_greater_than_requested: energyGreaterThanRequested.length,

            // -- OCPI --
            total_ocpi_sessions: ocpiSessions.length,
            ocpi_success_sessions: ocpiCompletedSuccess.length,
            ocpi_success_unique_users: ocpiSuccessUsers.size,
            ocpi_zero_energy_sessions: ocpiCompletedZeroEnergy.length,
            ocpi_zero_energy_users_retried_and_succeeded: ocpiZeroEnergyUsersRetriedAndSucceeded.length,
            ocpi_failed_sessions: ocpiFailed.length,
            ocpi_stopped_sessions: ocpiStopped.length,
            ocpi_top_cpo_completed: topCpoByCount(ocpiCompletedSuccess),
            ocpi_top_cpo_zero_energy: topCpoByCount(ocpiCompletedZeroEnergy),
            ocpi_top_cpo_failed: topCpoByCount(ocpiFailed),

            // -- Pulse --
            total_pulse_sessions: pulseSessions.length,
            pulse_success_sessions: pulseSuccessSessions.length,
            pulse_success_unique_users: pulseSuccessUsers.size,
            pulse_zero_energy_sessions: pulseZeroEnergySessions.length,
            pulse_zero_energy_users_retried_and_succeeded: pulseZeroEnergyUsersRetriedAndSucceeded.length,

            // -- Cross-system reconciliation --
            ocpi_final_cost_mismatch_vs_mymotor: ocpiFinalCostMismatch.length,
            ocpi_missing_in_mymotor: ocpiMissingInMyMotor.length,
            mymotor_final_cost_mismatch_vs_pulse: myMotorFinalCostMismatchVsPulse.length,
            pulse_pending_reconciliation: pulsePendingReconciliation.length

        };


        // ====================================================
        // WRITE REPORTS
        // ====================================================

        writeCSV('combined-daily-monitoring-summary.csv', [summary]);
        writeCSV('combined-energy-delivered-greater-than-requested.csv', energyGreaterThanRequested);
        writeCSV('combined-ocpi-final-cost-mismatch.csv', ocpiFinalCostMismatch);
        writeCSV('combined-ocpi-missing-in-mymotor.csv', ocpiMissingInMyMotor);
        writeCSV('combined-mymotor-final-cost-mismatch-vs-pulse.csv', myMotorFinalCostMismatchVsPulse);
        writeCSV('combined-pulse-pending-reconciliation.csv', pulsePendingReconciliation);


        // ====================================================
        // CONSOLE REPORT
        // ====================================================

        // Report day shown in the header: yesterday (IST) by default,
        // or REPORT_DATE=YYYY-MM-DD to override.
        const reportDay = process.env.REPORT_DATE
            ? new Date(`${process.env.REPORT_DATE}T12:00:00+05:30`)
            : new Date(Date.now() + 5.5 * 3600 * 1000 - 24 * 3600 * 1000);
        // D/M/YY, e.g. 2/12/26 (reportDay is shifted to IST, so read UTC parts)
        const reportDateLabel =
            `${reportDay.getUTCDate()}/${reportDay.getUTCMonth() + 1}/${String(reportDay.getUTCFullYear()).slice(-2)}`;

        const reportLines = [
            '-- My Motor --------------------------------------',
            `Total My Motor Sessions                          : ${summary.total_mymotor_sessions}`,
            `Total Success Sessions(ED &EC > 0)               : ${summary.mymotor_success_sessions}`,
            `Unique Users (Success Sessions)                  : ${summary.mymotor_unique_success_users}`,
            `Total Zero Energy Sessions                       : ${summary.mymotor_zero_energy_sessions}`,
            `Users with Zero Energy                           : ${summary.mymotor_users_with_zero_energy}`,
            `Zero Energy Users Retried & Succeeded(ED &EC > 0): ${summary.mymotor_zero_energy_users_retried_and_succeeded}`,
            `Energy Delivered > Requested (>1 kWh excess)     : ${summary.energy_delivered_greater_than_requested}`,
            '-- OCPI -------------------------------------------',
            `Total OCPI Sessions                              : ${summary.total_ocpi_sessions}`,
            `Total OCPI Success Sessions(ED > 0)              : ${summary.ocpi_success_sessions}`,
            `  Unique Users (Success Sessions)                : ${summary.ocpi_success_unique_users}`,
            `  Top CPO (Completed)                            : ${summary.ocpi_top_cpo_completed}`,
            `Total OCPI Zero Energy Sessions                  : ${summary.ocpi_zero_energy_sessions}`,
            `  Top CPO (Zero Energy)                          : ${summary.ocpi_top_cpo_zero_energy}`,
            `OCPI Zero Energy Users Retried & Succeeded(ED&EC>0): ${summary.ocpi_zero_energy_users_retried_and_succeeded}`,
            `OCPI Failed Sessions                             : ${summary.ocpi_failed_sessions}`,
            `  Top CPO (Failed)                               : ${summary.ocpi_top_cpo_failed}`,
            `OCPI Stopped Sessions                            : ${summary.ocpi_stopped_sessions}`,
            '-- Pulse --------------------------------------------',
            `Total Pulse Sessions                             : ${summary.total_pulse_sessions}`,
            `Total Pulse Success Sessions(ED &EC > 0)         : ${summary.pulse_success_sessions}`,
            `  Unique Users (Success Sessions)                : ${summary.pulse_success_unique_users}`,
            `Total Pulse Zero Energy Sessions                 : ${summary.pulse_zero_energy_sessions}`,
            `Pulse Zero Energy Users Retried & Succeeded(ED&EC>0): ${summary.pulse_zero_energy_users_retried_and_succeeded}`,
            '-- Cross-System Reconciliation ---------------------',
            `Final Cost Mismatches (My Motor != OCPI)         : ${summary.ocpi_final_cost_mismatch_vs_mymotor}`,
            `Missing in My Motor (present in OCPI only)       : ${summary.ocpi_missing_in_mymotor}`,
            `My Motor Final Cost != Pulse Final Cost          : ${summary.mymotor_final_cost_mismatch_vs_pulse}`,
            `Pulse Pending Reconciliation (CDR late)          : ${summary.pulse_pending_reconciliation}`
        ];

        console.log('');
        console.log('================================================');
        console.log('🚨 DAILY EV SESSION MONITORING REPORT');
        console.log(reportDateLabel);
        console.log('================================================');
        reportLines.forEach(line => console.log(line));


        // ====================================================
        // SLACK
        // Posts the same summary when SLACK_WEBHOOK_URL is set
        // in .env (Slack incoming webhook for the channel).
        // ====================================================

        if (process.env.SLACK_WEBHOOK_URL) {

            const slackText =
                `🚨 *DAILY EV SESSION MONITORING REPORT*\n${reportDateLabel}\n` +
                '```\n' + reportLines.join('\n') + '\n```';

            const res = await fetch(process.env.SLACK_WEBHOOK_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ text: slackText })
            });

            if (!res.ok) {
                throw new Error(`Slack post failed: HTTP ${res.status} ${await res.text()}`);
            }

            console.log('Posted summary to Slack');

        } else {

            console.log('SLACK_WEBHOOK_URL not set -- skipped Slack post');

        }

        console.log('================================================');
        console.log('');
        console.log('Reports generated:');
        console.log('  reports/combined-daily-monitoring-summary.csv');
        console.log('  reports/combined-energy-delivered-greater-than-requested.csv');
        console.log('  reports/combined-ocpi-final-cost-mismatch.csv');
        console.log('  reports/combined-ocpi-missing-in-mymotor.csv');
        console.log('  reports/combined-mymotor-final-cost-mismatch-vs-pulse.csv');
        console.log('  reports/combined-pulse-pending-reconciliation.csv');
        console.log('================================================');

    }
);
