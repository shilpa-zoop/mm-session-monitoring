// Reads a required value from .env (API keys are kept out of the code).
require('dotenv').config();

function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`${name} is missing in .env -- see .env.example`);
    }
    return value;
}

module.exports = { requireEnv };
