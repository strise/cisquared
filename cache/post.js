// Post step: save unless the primary key hit, the entry is read-only, or nothing changed.
'use strict';
const { saveEntry } = require('./lib.js');
process.exit(saveEntry(process.env, 'cache'));
