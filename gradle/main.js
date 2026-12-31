// Main step: restore the Gradle user home and, with an encryption key, the configuration cache.
'use strict';
const { appendFileSync } = require('node:fs');
const { delimited, input, restoreEntry } = require('../cache/lib.js');
const { gradleKeys } = require('./keys.js');

const HOME_PATHS = [
  '~/.gradle/caches', '~/.gradle/notifications', '~/.gradle/wrapper/dists',
  '!~/.gradle/caches/build-cache-1', '!~/.gradle/caches/journal-1', '!~/.gradle/caches/*.lock', '!~/.gradle/caches/gc.properties',
].join('\n');

async function main(env) {
  const keys = gradleKeys(env, input(env, 'workflow-job-context'));
  const readOnly = input(env, 'cache-read-only') === 'true' ? 'true' : 'false';
  const encryptionKey = input(env, 'cache-encryption-key');
  if (encryptionKey && env.GITHUB_ENV) {
    console.log(`::add-mask::${encryptionKey}`);
    appendFileSync(env.GITHUB_ENV, delimited('GRADLE_ENCRYPTION_KEY', encryptionKey));
  }
  const home = await restoreEntry(env, 'gradle_home', {
    path: HOME_PATHS, key: keys.home.key, 'restore-keys': `${keys.home.restoreJob}\n${keys.home.restoreAny}`,
    'read-only': readOnly, 'save-only-if-changed': 'true',
  });
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, delimited('cache-hit', home.outputs['cache-hit'] || 'false'));
  if (!encryptionKey) return home.code;
  // Gradle encrypts configuration cache entries with GRADLE_ENCRYPTION_KEY. Without a key it keeps its own in
  // the cached home, so the entries are cached only when a key is given. They are restored only next to this
  // job's own home: another job's entries can name jars this home lacks, and Gradle then builds without them.
  const root = input(env, 'build-root-directory') || '.';
  const ownHome = (home.outputs['cache-matched-key'] || '').startsWith(keys.home.restoreJob);
  const cc = await restoreEntry(env, 'gradle_cc', {
    path: `${root}/.gradle/configuration-cache`, key: keys.cc.key, 'restore-keys': ownHome ? keys.cc.restoreJob : '',
    'read-only': readOnly, 'save-only-if-changed': 'true',
  });
  return home.code || cc.code;
}

main(process.env).then((code) => process.exit(code), (error) => {
  console.log(`::error::cisquared gradle: ${error.message}`);
  process.exit(1);
});
