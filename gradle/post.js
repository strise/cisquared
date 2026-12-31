// Post step: save the configuration cache and the Gradle user home when they changed and may be saved.
'use strict';
const { saveEntry } = require('../cache/lib.js');
const cc = saveEntry(process.env, 'gradle_cc');
const home = saveEntry(process.env, 'gradle_home');
process.exit(cc || home);
