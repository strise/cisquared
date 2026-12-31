// Main step: restore the entry and set the actions/cache outputs.
'use strict';
const { input, restoreEntry } = require('./lib.js');
const NAMES = ['path', 'key', 'restore-keys', 'lookup-only', 'fail-on-cache-miss', 'read-only', 'save-only-if-changed'];
const inputs = Object.fromEntries(NAMES.map((name) => [name, input(process.env, name)]));
restoreEntry(process.env, 'cache', inputs, { outputs: true }).then(({ code }) => process.exit(code), (error) => {
  console.log(`::error::cisquare-cache: ${error.message}`);
  process.exit(1);
});
