import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({

    testDir: './tests',

    use: {
        baseURL: 'https://console.pulseenergy.io',

        // Reuse Pulse authenticated session (created by tests/auth.setup.spec.js)
        storageState: 'playwright/.auth/pulse-user.json',

        headless: true,

        trace: 'on-first-retry'
    }

});
