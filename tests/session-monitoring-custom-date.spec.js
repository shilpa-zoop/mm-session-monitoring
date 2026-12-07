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

const PULSE_FILE = path.join(
    __dirname,
    '../test-data/pulse-custom-session-details.csv'
);

const REPORT_DIR = path.join(
    __dirname,
    '../reports'
);


// ============================================================
// COST TOLERANCE
// ============================================================

// Difference greater than ₹0.01 will be treated as mismatch

// Final cost mismatch only when the difference is more than Rs 1
const COST_TOLERANCE = 1;


// ============================================================
// READ CSV
// ============================================================

function readCSV(filePath) {

    if (!fs.existsSync(filePath)) {

        throw new Error(
            `File not found: ${filePath}`
        );

    }


    const content =
        fs.readFileSync(
            filePath,
            'utf8'
        );


    return parse(
        content,
        {
            columns: true,
            skip_empty_lines: true,
            bom: true,
            relax_column_count: true
        }
    );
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


    const number =
        Number(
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

    // ========================================================
    // CREATE REPORT DIRECTORY
    // ========================================================

    if (!fs.existsSync(REPORT_DIR)) {

        fs.mkdirSync(
            REPORT_DIR,
            {
                recursive: true
            }
        );

    }


    const filePath =
        path.join(
            REPORT_DIR,
            fileName
        );


    // ========================================================
    // NO RECORDS
    // ========================================================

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


    // ========================================================
    // GET ALL COLUMNS
    // ========================================================

    const headers = [
        ...new Set(
            data.flatMap(
                row =>
                    Object.keys(row)
            )
        )
    ];


    // ========================================================
    // ESCAPE CSV VALUE
    // ========================================================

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
            stringValue.includes('\n') ||
            stringValue.includes('\r')
        ) {

            return `"${stringValue.replace(
                /"/g,
                '""'
            )}"`;

        }


        return stringValue;

    }


    // ========================================================
    // CREATE ROWS
    // ========================================================

    const rows = [];


    // Header

    rows.push(
        headers
            .map(
                escapeCSV
            )
            .join(',')
    );


    // Data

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


    // ========================================================
    // WRITE FILE
    // ========================================================

    fs.writeFileSync(
        filePath,
        rows.join('\n'),
        'utf8'
    );


    console.log(
        `Report created: ${filePath}`
    );

}


// ============================================================
// CREATE COMPLETE SESSION DETAILS
// ============================================================

function createSessionDetails(
    myMotor,
    pulse
) {

    return {

        // ====================================================
        // MY MOTOR
        // ====================================================

        mymotor_session_pid:
            clean(
                myMotor?.session_pid
            ),

        mymotor_transaction_id:
            clean(
                myMotor?.transaction_id
            ),

        mymotor_user_pid:
            clean(
                myMotor?.user_pid
            ),

        mymotor_location_pid:
            clean(
                myMotor?.location_pid
            ),

        mymotor_location_name:
            clean(
                myMotor?.location_name
            ),

        mymotor_charger_brand:
            clean(
                myMotor?.charger_brand
            ),

        mymotor_status:
            clean(
                myMotor?.status
            ),

        mymotor_start_time:
            clean(
                myMotor?.start_time
            ),

        mymotor_end_time:
            clean(
                myMotor?.end_time
            ),

        mymotor_energy_consumed:
            toNumber(
                myMotor?.energy_consumed
            ),

        mymotor_energy_delivered:
            toNumber(
                myMotor?.energy_delivered_so_far
            ),

        mymotor_requested_energy:
            toNumber(
                myMotor?.units_requested_in_kwh
            ),

        mymotor_estimated_cost:
            toNumber(
                myMotor?.estimated_cost
            ),

        mymotor_final_cost:
            toNumber(
                myMotor?.final_cost
            ),

        mymotor_elapsed_duration_mins:
            toNumber(
                myMotor?.elapsed_duration_in_mins
            ),

        mymotor_price_per_kwh:
            toNumber(
                myMotor?.price_in_kwh
            ),


        // ====================================================
        // PULSE
        // ====================================================

        pulse_id:
            clean(
                pulse?.id
            ),

        pulse_status:
            clean(
                pulse?.status
            ),

        pulse_start_timestamp:
            clean(
                pulse?.start_timestamp
            ),

        pulse_stop_timestamp:
            clean(
                pulse?.stop_timestamp
            ),

        pulse_stop_reason:
            clean(
                pulse?.stop_reason
            ),

        pulse_energy_delivered:
            toNumber(
                pulse?.energy_delivered
            ),

        pulse_charging_duration:
            toNumber(
                pulse?.charging_duration
            ),

        pulse_final_cost:
            toNumber(
                pulse?.final_cost
            ),

        pulse_charge_point_id:
            clean(
                pulse?.charge_point_id
            ),

        pulse_connector_id:
            clean(
                pulse?.charge_point_connector_id
            ),


        // ====================================================
        // COMPARISON
        // ====================================================

        energy_difference:

            (
                toNumber(
                    myMotor?.energy_delivered_so_far
                ) !== null &&

                toNumber(
                    pulse?.energy_delivered
                ) !== null
            )

                ?

                Number(
                    (
                        toNumber(
                            myMotor.energy_delivered_so_far
                        ) -
                        toNumber(
                            pulse.energy_delivered
                        )
                    ).toFixed(3)
                )

                :

                '',


        final_cost_difference:

            (
                toNumber(
                    myMotor?.final_cost
                ) !== null &&

                toNumber(
                    pulse?.final_cost
                ) !== null
            )

                ?

                Number(
                    (
                        toNumber(
                            myMotor.final_cost
                        ) -
                        toNumber(
                            pulse.final_cost
                        )
                    ).toFixed(2)
                )

                :

                ''

    };

}


// ============================================================
// FLAT ROW FOR ANOMALY / PENDING RECONCILIATION REPORTS
//
// A simplified, consistent column set (issue column always
// first) so these reports can be used directly after download
// without re-arranging columns.
// ============================================================

function createFlatRow(
    issue,
    myMotor,
    pulse,
    excessEnergy = null
) {

    return {

        issue:
            issue,

        session_pid:
            clean(myMotor?.session_pid),

        transaction_id:
            clean(myMotor?.transaction_id),

        energy_delivered_so_far:
            toNumber(myMotor?.energy_delivered_so_far),

        excess_energy:
            excessEnergy,

        energy_consumed:
            toNumber(myMotor?.energy_consumed),

        elapsed_duration_in_mins:
            toNumber(myMotor?.elapsed_duration_in_mins),

        final_cost:
            toNumber(myMotor?.final_cost),

        initial_soc:
            toNumber(myMotor?.initial_soc),

        current_soc:
            toNumber(myMotor?.current_soc),

        start_time:
            clean(myMotor?.start_time),

        end_time:
            clean(myMotor?.end_time),

        location_pid:
            clean(myMotor?.location_pid),

        location_name:
            clean(myMotor?.location_name),

        charger_brand:
            clean(myMotor?.charger_brand),

        user_pid:
            clean(myMotor?.user_pid),

        price_in_kwh:
            toNumber(myMotor?.price_in_kwh),

        units_requested_in_kwh:
            toNumber(myMotor?.units_requested_in_kwh),

        estimated_cost:
            toNumber(myMotor?.estimated_cost)

    };
}


// ============================================================
// FLAT ROW FOR FINAL COST MISMATCH REPORT
//
// Same flat shape, but final_cost is split into both platforms'
// values plus the difference, since that is the whole point of
// this report.
// ============================================================

function createFinalCostMismatchRow(
    issue,
    myMotor,
    pulse,
    costDifference
) {

    return {

        issue:
            issue,

        session_pid:
            clean(myMotor?.session_pid),

        transaction_id:
            clean(myMotor?.transaction_id),

        mymotor_final_cost:
            toNumber(myMotor?.final_cost),

        pulse_final_cost:
            toNumber(pulse?.final_cost),

        final_cost_difference:
            costDifference,

        energy_delivered_so_far:
            toNumber(myMotor?.energy_delivered_so_far),

        energy_consumed:
            toNumber(myMotor?.energy_consumed),

        elapsed_duration_in_mins:
            toNumber(myMotor?.elapsed_duration_in_mins),

        initial_soc:
            toNumber(myMotor?.initial_soc),

        current_soc:
            toNumber(myMotor?.current_soc),

        start_time:
            clean(myMotor?.start_time),

        end_time:
            clean(myMotor?.end_time),

        location_pid:
            clean(myMotor?.location_pid),

        location_name:
            clean(myMotor?.location_name),

        charger_brand:
            clean(myMotor?.charger_brand),

        user_pid:
            clean(myMotor?.user_pid),

        price_in_kwh:
            toNumber(myMotor?.price_in_kwh),

        units_requested_in_kwh:
            toNumber(myMotor?.units_requested_in_kwh),

        estimated_cost:
            toNumber(myMotor?.estimated_cost)

    };
}


// ============================================================
// MAIN TEST
// ============================================================

test(
    'Custom Date EV Session Monitoring',
    async () => {

        console.log('');

        console.log(
            '================================================'
        );

        console.log(
            '🚨 CUSTOM DATE EV SESSION MONITORING REPORT'
        );

        console.log(
            '================================================'
        );


        // ====================================================
        // READ MY MOTOR
        // ====================================================

        console.log(
            '\nReading My Motor session data...'
        );


        const myMotorSessions =
            readCSV(
                MYMOTOR_FILE
            );


        console.log(
            `Total My Motor Sessions: ${myMotorSessions.length}`
        );


        // ====================================================
        // READ PULSE
        // ====================================================

        console.log(
            '\nReading Pulse session data...'
        );


        const pulseSessions =
            readCSV(
                PULSE_FILE
            );


        console.log(
            `Total Pulse Sessions: ${pulseSessions.length}`
        );


        // ====================================================
        // MATCHING LOGIC
        // ====================================================

        /*
        
        My Motor:
        transaction_id

                MATCHES

        Pulse:
        id

        */


        // ====================================================
        // CREATE PULSE MAP
        // ====================================================

        const pulseMap =
            new Map();


        for (
            const pulse
            of pulseSessions
        ) {

            const pulseId =
                clean(
                    pulse.id
                );


            if (
                pulseId
            ) {

                pulseMap.set(
                    pulseId,
                    pulse
                );

            }

        }


        // ====================================================
        // CREATE MY MOTOR MAP
        // ====================================================

        const myMotorMap =
            new Map();


        for (
            const myMotor
            of myMotorSessions
        ) {

            const transactionId =
                clean(
                    myMotor.transaction_id
                );


            if (
                transactionId
            ) {

                myMotorMap.set(
                    transactionId,
                    myMotor
                );

            }

        }


        // ====================================================
        // RESULT ARRAYS
        // ====================================================

        const matchedSessions = [];

        const myMotorMissingInPulse = [];

        const pulseMissingInMyMotor = [];

        const energyGreaterThanRequested = [];

        const finalCostGreaterThanEstimated = [];

        const zeroEnergySessions = [];

        const successSessions = [];

        const zeroEnergyWithFinalCost = [];

        // NEW VALIDATION
        const energyDeliveredButConsumedZero = [];

        const finalCostMismatch = [];

        const pendingReconciliation = [];

        const matchDiagnostics = [];


        // ====================================================
        // MATCH MY MOTOR -> PULSE
        // ====================================================

        for (
            const myMotor
            of myMotorSessions
        ) {

            const transactionId =
                clean(
                    myMotor.transaction_id
                );


            // =================================================
            // FIND PULSE
            // =================================================

            const pulse =
                pulseMap.get(
                    transactionId
                );


            // =================================================
            // MY MOTOR MISSING IN PULSE
            // =================================================

            if (
                !pulse
            ) {

                myMotorMissingInPulse.push({

                    issue:
                        'My Motor session missing in Pulse',

                    ...createSessionDetails(
                        myMotor,
                        null
                    )

                });


                matchDiagnostics.push({

                    match_status:
                        'MY_MOTOR_MISSING_IN_PULSE',

                    mymotor_transaction_id:
                        transactionId,

                    pulse_id:
                        '',

                    mymotor_session_pid:
                        myMotor.session_pid,

                    location_name:
                        myMotor.location_name,

                    charger_brand:
                        myMotor.charger_brand

                });


                continue;

            }


            // =================================================
            // MATCHED
            // =================================================

            matchedSessions.push({

                ...createSessionDetails(
                    myMotor,
                    pulse
                )

            });


            matchDiagnostics.push({

                match_status:
                    'MATCHED',

                mymotor_transaction_id:
                    transactionId,

                pulse_id:
                    pulse.id,

                mymotor_session_pid:
                    myMotor.session_pid,

                location_name:
                    myMotor.location_name,

                charger_brand:
                    myMotor.charger_brand

            });


            // =================================================
            // VALUES
            // =================================================

            const energyDelivered =
                toNumber(
                    myMotor.energy_delivered_so_far
                );


            const energyConsumed =
                toNumber(
                    myMotor.energy_consumed
                );


            const requestedEnergy =
                toNumber(
                    myMotor.units_requested_in_kwh
                );


            const estimatedCost =
                toNumber(
                    myMotor.estimated_cost
                );


            const myMotorFinalCost =
                toNumber(
                    myMotor.final_cost
                );


            const pulseFinalCost =
                toNumber(
                    pulse.final_cost
                );


            const pulseEnergyDelivered =
                toNumber(
                    pulse.energy_delivered
                );


            // =================================================
            // 1. ENERGY DELIVERED > REQUESTED
            // =================================================

            if (
                energyDelivered !== null &&
                requestedEnergy !== null &&
                energyDelivered >
                requestedEnergy
            ) {

                energyGreaterThanRequested.push(
                    createFlatRow(
                        'Energy Delivered > Requested Energy',
                        myMotor,
                        pulse,
                        Number(
                            (
                                energyDelivered -
                                requestedEnergy
                            ).toFixed(3)
                        )
                    )
                );

            }


            // =================================================
            // 2. FINAL COST > ESTIMATED COST
            // =================================================

            if (
                myMotorFinalCost !== null &&
                estimatedCost !== null &&
                myMotorFinalCost >
                estimatedCost
            ) {

                finalCostGreaterThanEstimated.push(
                    createFlatRow(
                        'Final Cost > Estimated Cost',
                        myMotor,
                        pulse
                    )
                );

            }


            // =================================================
            // 3. ED > 0 BUT EC = 0
            // =================================================

            if (
                energyDelivered !== null &&
                energyConsumed !== null &&
                energyDelivered > 0 &&
                energyConsumed === 0
            ) {

                energyDeliveredButConsumedZero.push({

                    issue:
                        'Energy Delivered > 0 but Energy Consumed = 0',

                    energy_delivered:
                        energyDelivered,

                    energy_consumed:
                        energyConsumed,

                    ...createSessionDetails(
                        myMotor,
                        pulse
                    )

                });

            }


            // =================================================
            // 4. ZERO ENERGY + FINAL COST > 0
            // =================================================

            if (
                (
                    energyDelivered === 0 ||
                    energyConsumed === 0
                ) &&
                myMotorFinalCost !== null &&
                myMotorFinalCost > 0
            ) {

                zeroEnergyWithFinalCost.push(
                    createFlatRow(
                        'Zero Energy + Final Cost > 0',
                        myMotor,
                        pulse
                    )
                );

            }


            // =================================================
            // 5. TOTAL ZERO ENERGY
            // =================================================

            if (
                energyDelivered === 0 ||
                energyConsumed === 0
            ) {

                zeroEnergySessions.push({

                    ...createSessionDetails(
                        myMotor,
                        pulse
                    )

                });

            }


            // =================================================
            // 5b. SUCCESS SESSION
            //
            // Status = Completed AND Energy Delivered > 0 AND
            // Energy Consumed > 0
            // =================================================

            if (
                clean(
                    myMotor.status
                ).toLowerCase() === 'completed' &&
                energyDelivered !== null &&
                energyConsumed !== null &&
                energyDelivered > 0 &&
                energyConsumed > 0
            ) {

                successSessions.push({

                    ...createSessionDetails(
                        myMotor,
                        pulse
                    )

                });

            }


            // =================================================
            // 6a. PENDING RECONCILIATION
            //
            // Pulse already has the CDR (energy_delivered > 0)
            // but My Motor's recon has not run for this session
            // yet (energy_delivered_so_far still 0). This is a
            // late-CDR timing gap, not a real cost mismatch, so
            // it is routed to its own report instead of
            // final-cost-mismatch.csv.
            // =================================================

            const isPendingReconciliation =
                pulseEnergyDelivered !== null &&
                pulseEnergyDelivered > 0 &&
                energyDelivered === 0;


            if (
                isPendingReconciliation
            ) {

                pendingReconciliation.push(
                    createFlatRow(
                        'Pending Reconciliation - Pulse CDR received but My Motor recon not run yet',
                        myMotor,
                        pulse
                    )
                );

            } else if (
                myMotorFinalCost !== null &&
                pulseFinalCost !== null
            ) {

                const difference =
                    Math.abs(
                        myMotorFinalCost -
                        pulseFinalCost
                    );


                if (
                    difference >
                    COST_TOLERANCE
                ) {

                    finalCostMismatch.push(
                        createFinalCostMismatchRow(
                            'My Motor Final Cost != Pulse Final Cost',
                            myMotor,
                            pulse,
                            Number(
                                difference.toFixed(2)
                            )
                        )
                    );

                }

            }

        }


        // ====================================================
        // FIND PULSE MISSING IN MY MOTOR
        // ====================================================

        for (
            const pulse
            of pulseSessions
        ) {

            const pulseId =
                clean(
                    pulse.id
                );


            const myMotor =
                myMotorMap.get(
                    pulseId
                );


            if (
                !myMotor
            ) {

                pulseMissingInMyMotor.push({

                    issue:
                        'Pulse session missing in My Motor',

                    ...createSessionDetails(
                        null,
                        pulse
                    )

                });


                matchDiagnostics.push({

                    match_status:
                        'PULSE_MISSING_IN_MY_MOTOR',

                    pulse_id:
                        pulseId,

                    energy_delivered:
                        toNumber(
                            pulse?.energy_delivered
                        ),

                    charging_duration:
                        toNumber(
                            pulse?.charging_duration
                        ),

                    final_cost:
                        toNumber(
                            pulse?.final_cost
                        ),

                    created_on:
                        clean(
                            pulse?.created_on
                        )

                });

            }

        }


        // ====================================================
        // ZERO ENERGY USERS
        // ====================================================

        const zeroEnergyUserMap =
            new Map();


        for (
            const session
            of zeroEnergySessions
        ) {

            const userPid =
                clean(
                    session.mymotor_user_pid
                );


            if (
                !userPid
            ) {

                continue;

            }


            if (
                !zeroEnergyUserMap.has(
                    userPid
                )
            ) {

                zeroEnergyUserMap.set(
                    userPid,
                    []
                );

            }


            zeroEnergyUserMap
                .get(userPid)
                .push(
                    session
                );

        }


        // ====================================================
        // SUCCESS SESSIONS PER USER (RAW MY MOTOR DATA)
        //
        // Independent of Pulse matching -- searches every My
        // Motor session (not just matched ones) for a session
        // where the user actually succeeded (Status = Completed,
        // Energy Delivered > 0, Energy Consumed > 0), so we can
        // tell if a zero-energy user retried and succeeded
        // afterwards.
        // ====================================================

        const successSessionsByUser =
            new Map();


        for (
            const myMotorSession
            of myMotorSessions
        ) {

            const userPid =
                clean(
                    myMotorSession.user_pid
                );

            if (
                !userPid
            ) {
                continue;
            }


            const energyDeliveredRaw =
                toNumber(
                    myMotorSession.energy_delivered_so_far
                );

            const energyConsumedRaw =
                toNumber(
                    myMotorSession.energy_consumed
                );


            const isSuccessSession =
                clean(
                    myMotorSession.status
                ).toLowerCase() === 'completed' &&
                energyDeliveredRaw !== null &&
                energyConsumedRaw !== null &&
                energyDeliveredRaw > 0 &&
                energyConsumedRaw > 0;


            if (
                !isSuccessSession
            ) {
                continue;
            }


            if (
                !successSessionsByUser.has(
                    userPid
                )
            ) {

                successSessionsByUser.set(
                    userPid,
                    []
                );
            }


            successSessionsByUser
                .get(userPid)
                .push(
                    myMotorSession
                );
        }


        const zeroEnergyUserSummary = [];


        for (
            const [
                userPid,
                sessions
            ]
            of zeroEnergyUserMap
        ) {

            const successSessionsForUser =
                successSessionsByUser.get(
                    userPid
                ) ?? [];


            zeroEnergyUserSummary.push({

                user_pid:
                    userPid,

                zero_energy_session_count:
                    sessions.length,

                had_success_session:
                    successSessionsForUser.length > 0
                        ? 'Yes'
                        : 'No',

                success_session_count:
                    successSessionsForUser.length,

                success_session_ids:
                    [
                        ...new Set(
                            successSessionsForUser
                                .map(
                                    s =>
                                        s.session_pid
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                success_transaction_ids:
                    [
                        ...new Set(
                            successSessionsForUser
                                .map(
                                    s =>
                                        s.transaction_id
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                session_ids:
                    [
                        ...new Set(
                            sessions
                                .map(
                                    s =>
                                        s.mymotor_session_pid
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                transaction_ids:
                    [
                        ...new Set(
                            sessions
                                .map(
                                    s =>
                                        s.mymotor_transaction_id
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                location_pids:
                    [
                        ...new Set(
                            sessions
                                .map(
                                    s =>
                                        s.mymotor_location_pid
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                location_names:
                    [
                        ...new Set(
                            sessions
                                .map(
                                    s =>
                                        s.mymotor_location_name
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | '),

                charger_brands:
                    [
                        ...new Set(
                            sessions
                                .map(
                                    s =>
                                        s.mymotor_charger_brand
                                )
                                .filter(Boolean)
                        )
                    ]
                    .join(' | ')

            });

        }


        // ====================================================
        // WRITE REPORTS
        // ====================================================

        writeCSV(
            'anomaly-report.csv',
            [
                ...energyGreaterThanRequested,
                ...finalCostGreaterThanEstimated,
                ...zeroEnergyWithFinalCost
            ]
        );


        writeCSV(
            'final-cost-mismatch.csv',
            finalCostMismatch
        );


        writeCSV(
            'pending-reconciliation.csv',
            pendingReconciliation
        );


        writeCSV(
            'zero-energy-user-details.csv',
            zeroEnergySessions
        );


        writeCSV(
            'zero-energy-user-summary.csv',
            zeroEnergyUserSummary
        );


        // NEW REPORT
        writeCSV(
            'energy-delivered-but-consumed-zero.csv',
            energyDeliveredButConsumedZero
        );


        writeCSV(
            'session-match-diagnostics.csv',
            matchDiagnostics
        );


        // ====================================================
        // SUMMARY
        // ====================================================

        // ====================================================
        // UNIQUE USERS WITH SUCCESS SESSIONS
        // ====================================================

        const uniqueSuccessUsers =
            new Set(
                successSessions
                    .map(
                        session =>
                            session.mymotor_user_pid
                    )
                    .filter(Boolean)
            ).size;


        const summary = {

            total_mymotor_sessions:
                myMotorSessions.length,

            total_pulse_sessions:
                pulseSessions.length,

            matched_sessions:
                matchedSessions.length,

            mymotor_missing_in_pulse:
                myMotorMissingInPulse.length,

            pulse_missing_in_mymotor:
                pulseMissingInMyMotor.length,

            energy_delivered_greater_than_requested:
                energyGreaterThanRequested.length,

            final_cost_greater_than_estimated:
                finalCostGreaterThanEstimated.length,

            energy_delivered_greater_than_zero_but_consumed_zero:
                energyDeliveredButConsumedZero.length,

            zero_energy_plus_final_cost:
                zeroEnergyWithFinalCost.length,

            mymotor_vs_pulse_final_cost_mismatch:
                finalCostMismatch.length,

            pending_reconciliation:
                pendingReconciliation.length,

            total_zero_energy_sessions:
                zeroEnergySessions.length,

            users_with_zero_energy:
                zeroEnergyUserSummary.length,

            zero_energy_users_retried_and_succeeded:
                zeroEnergyUserSummary.filter(
                    user =>
                        user.had_success_session === 'Yes'
                ).length,

            total_success_sessions:
                successSessions.length,

            unique_users_success_sessions:
                uniqueSuccessUsers

        };


        // ====================================================
        // SUMMARY CSV
        // ====================================================

        writeCSV(
            'custom-date-monitoring-summary.csv',
            [
                summary
            ]
        );


        // ====================================================
        // CONSOLE REPORT
        // ====================================================

        console.log('');

        console.log(
            '================================================'
        );

        console.log(
            '🚨 CUSTOM DATE EV SESSION MONITORING REPORT'
        );

        console.log(
            '================================================'
        );


        console.log(
            `Total My Motor Sessions: ${summary.total_mymotor_sessions}`
        );


        console.log(
            `Total Success Sessions(ED &EC > 0): ${summary.total_success_sessions}`
        );


        console.log(
            `Unique Users (Success Sessions): ${summary.unique_users_success_sessions}`
        );


        console.log(
            `Total Zero Energy Sessions: ${summary.total_zero_energy_sessions}`
        );


        console.log(
            `Users with Zero Energy: ${summary.users_with_zero_energy}`
        );


        console.log(
            `Zero Energy Users Retried & Succeeded(ED &EC > 0): ${summary.zero_energy_users_retried_and_succeeded}`
        );


        console.log(
            `Total Pulse Sessions: ${summary.total_pulse_sessions}`
        );


        console.log(
            `Matched Sessions: ${summary.matched_sessions}`
        );


        console.log(
            `My Motor Missing in Pulse: ${summary.mymotor_missing_in_pulse}`
        );


        console.log(
            `Pulse Missing in My Motor: ${summary.pulse_missing_in_mymotor}`
        );


        console.log(
            `Energy Delivered > Requested: ${summary.energy_delivered_greater_than_requested}`
        );


        console.log(
            `Final Cost > Estimated: ${summary.final_cost_greater_than_estimated}`
        );


        console.log(
            `Energy Delivered > 0 but Energy Consumed = 0: ${summary.energy_delivered_greater_than_zero_but_consumed_zero}`
        );


        console.log(
            `Zero Energy + Final Cost: ${summary.zero_energy_plus_final_cost}`
        );


        console.log(
            `My Motor Final Cost != Pulse Final Cost: ${summary.mymotor_vs_pulse_final_cost_mismatch}`
        );


        console.log(
            `Pending Reconciliation (CDR late): ${summary.pending_reconciliation}`
        );


        console.log(
            '================================================'
        );


        console.log('');

        console.log(
            'Reports generated:'
        );


        console.log(
            'reports/custom-date-monitoring-summary.csv'
        );


        console.log(
            'reports/anomaly-report.csv'
        );


        console.log(
            'reports/final-cost-mismatch.csv'
        );


        console.log(
            'reports/pending-reconciliation.csv'
        );


        console.log(
            'reports/zero-energy-user-summary.csv'
        );


        console.log(
            'reports/zero-energy-user-details.csv'
        );


        console.log(
            'reports/energy-delivered-but-consumed-zero.csv'
        );


        console.log(
            'reports/session-match-diagnostics.csv'
        );


        console.log(
            '================================================'
        );

    }
);