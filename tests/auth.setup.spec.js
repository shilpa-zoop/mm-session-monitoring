import { test as setup } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

// Start logged out: the saved login file does not exist yet on first run.
setup.use({ storageState: { cookies: [], origins: [] } });

const authFile = 'playwright/.auth/pulse-user.json';

setup('Authenticate to Pulse CMS', async ({ page }) => {

    console.log('Opening Pulse CMS...');

    await page.goto(process.env.PULSE_CMS_URL, {
        waitUntil: 'domcontentloaded'
    });

    console.log('Current URL:', page.url());

    // Enter email
    await page.locator('input[type="email"]').fill(
        process.env.PULSE_EMAIL
    );

    console.log('Email entered');

    // Click Send OTP
    await page.getByRole('button', {
        name: /send otp|continue|login/i
    }).click();

    console.log('OTP sent');

    console.log('====================================');
    console.log('Enter OTP manually in the browser');
    console.log('Then click Verify OTP & Login');
    console.log('====================================');

    // Wait until you manually complete OTP login
    await page.waitForURL(
        url => !url.pathname.includes('/login'),
        {
            timeout: 120000
        }
    );

    console.log('Pulse login successful');

    // Save authenticated session
    await page.context().storageState({
        path: authFile
    });

    console.log(
        `Authentication state saved: ${authFile}`
    );
});