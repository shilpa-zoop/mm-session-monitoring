import { test as setup, expect } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

// Start logged out: the saved login file does not exist yet on first run.
setup.use({ storageState: { cookies: [], origins: [] } });

const authFile =
    'playwright/.auth/mymotor-user.json';

setup(
    'Authenticate to My Motor EV Ops',
    async ({ page }) => {

        console.log(
            'Opening My Motor EV Ops login page...'
        );

        // ==========================================
        // 1. OPEN LOGIN PAGE
        // ==========================================

        await page.goto(
            'https://support-ev.mymotor.one/',
            {
                waitUntil: 'domcontentloaded'
            }
        );

        console.log(
            'My Motor login page opened'
        );


        // ==========================================
        // 2. ENTER EMAIL
        // ==========================================

        await page
            .getByRole(
                'textbox',
                {
                    name: 'you@zoop.energy'
                }
            )
            .fill(
                process.env.MYMOTOR_EMAIL
            );

        console.log(
            'My Motor email entered'
        );


        // ==========================================
        // 3. ENTER PASSWORD
        // ==========================================

        await page
            .getByRole(
                'textbox',
                {
                    name: 'Enter your password'
                }
            )
            .fill(
                process.env.MYMOTOR_PASSWORD
            );

        console.log(
            'My Motor password entered'
        );


        // ==========================================
        // 4. CLICK SIGN IN
        // ==========================================

        await page
            .getByRole(
                'button',
                {
                    name: 'Sign in to console'
                }
            )
            .click();

        console.log(
            'Sign in button clicked'
        );


        // ==========================================
        // 5. WAIT FOR LOGIN
        // ==========================================

        await page.waitForTimeout(
            3000
        );

        console.log(
            `Current URL: ${page.url()}`
        );


        // ==========================================
        // 6. VERIFY LOGIN
        // ==========================================

        await expect(
            page
                .getByRole(
                    'button',
                    {
                        name: 'Sessions',
                        exact: true
                    }
                )
        ).toBeVisible({
            timeout: 30000
        });

        console.log(
            'My Motor login successful'
        );


        // ==========================================
        // 7. SAVE AUTHENTICATION STATE
        // ==========================================

        await page
            .context()
            .storageState({
                path: authFile
            });

        console.log(
            `Authentication state saved at: ${authFile}`
        );

    }
);