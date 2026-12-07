import { test } from '@playwright/test';
import fs from 'fs';

test('Collect Yesterday Pulse CMS Transaction IDs', async ({ page }) => {

    // ==========================================
    // Configuration
    // ==========================================

    const billsUrl =
        'https://console.pulseenergy.io/user/6kX34iF0f8j1PrCTOwJi#bills';

    const outputFile =
        'test-data/pulse-cms-transaction-ids.json';


    // ==========================================
    // 1. Open Pulse CMS Bills page
    // ==========================================

    await page.goto(billsUrl, {
        waitUntil: 'domcontentloaded'
    });

    console.log('Bills page opened');


    // ==========================================
    // 2. Click Date Filter
    // ==========================================

    await page.locator(
        'xpath=//*[@id="simple-tabpanel-1"]/div/div/div[1]/div/div/button'
    ).click();

    console.log('Date filter opened');


    // ==========================================
    // 3. Select Yesterday
    // ==========================================

    await page.locator(
        'xpath=//*[@id="basic-menu"]/div[3]/ul/li[2]'
    ).click();

    console.log('Yesterday selected');


    // ==========================================
    // 4. Wait for Bills data to refresh
    // ==========================================

    await page.waitForTimeout(3000);

    console.log('Bills data refreshed');


    // ==========================================
    // 5. Collect all Pulse CMS URL IDs
    // ==========================================

    const transactionIds = new Set();

    let previousCount = 0;
    let noNewLinksCount = 0;

    while (true) {

        // Find all currently loaded Charge Transaction links
        const links = await page.locator(
            'a[href*="/charge-txn/"]'
        ).evaluateAll(elements =>
            elements
                .map(element => element.getAttribute('href'))
                .filter(Boolean)
        );


        // Extract only the CMS URL ID
        for (const href of links) {

            const cmsTransactionId =
                href.split('/charge-txn/')[1];

            if (cmsTransactionId) {

                transactionIds.add(
                    cmsTransactionId
                );
            }
        }


        console.log(
            `Currently collected CMS URL IDs: ${transactionIds.size}`
        );


        // ==========================================
        // Check if scrolling loaded new transactions
        // ==========================================

        if (
            transactionIds.size === previousCount
        ) {

            noNewLinksCount++;

        } else {

            noNewLinksCount = 0;
        }


        previousCount =
            transactionIds.size;


        // ==========================================
        // Stop after 3 scrolls with no new data
        // ==========================================

        if (noNewLinksCount >= 3) {

            console.log(
                'No new transactions found after scrolling.'
            );

            break;
        }


        // ==========================================
        // Scroll down to load more transactions
        // ==========================================

        await page.mouse.wheel(
            0,
            1500
        );


        // Wait for more data to load
        await page.waitForTimeout(2000);
    }


    // ==========================================
    // 6. Convert Set to Array
    // ==========================================

    const transactionIdList =
        [...transactionIds];


    // ==========================================
    // 7. Prepare output
    // ==========================================

    const output = {

        date: 'yesterday',

        collected_at:
            new Date().toISOString(),

        total_transactions:
            transactionIdList.length,

        transaction_ids:
            transactionIdList
    };


    // ==========================================
    // 8. Create test-data folder
    // ==========================================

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


    // ==========================================
    // 9. Save CMS URL IDs
    // ==========================================

    fs.writeFileSync(

        outputFile,

        JSON.stringify(
            output,
            null,
            2
        )
    );


    // ==========================================
    // 10. Print final result
    // ==========================================

    console.log(
        '=========================================='
    );

    console.log(
        'Pulse CMS Transaction Collection Completed'
    );

    console.log(
        `Total Transactions: ${transactionIdList.length}`
    );

    console.log(
        `Saved File: ${outputFile}`
    );

    console.log(
        '=========================================='
    );


    // Print every CMS URL ID
    transactionIdList.forEach(
        (id, index) => {

            console.log(
                `${index + 1}. ${id}`
            );

        }
    );

});