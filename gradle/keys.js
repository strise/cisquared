// Gradle cache keys, as gradle/actions/setup-gradle names them, so entries from either action line up:
//   [GRADLE_BUILD_ACTION_CACHE_KEY_PREFIX]gradle-home-v1|<os>-<arch>|<job>[<md5 of the matrix JSON>]-<sha>
// Restore keys fall back to the newest entry of the same job, then of any job.
'use strict';
const { createHash } = require('node:crypto');

function gradleKeys(env, jobContext) {
  const arch = { x64: 'X64', arm64: 'ARM64' }[process.arch] || process.arch.toUpperCase();
  const prefix = env.GRADLE_BUILD_ACTION_CACHE_KEY_PREFIX || '';
  const os = env.RUNNER_OS || 'Linux';
  const job = `${env.GITHUB_JOB || 'job'}[${createHash('md5').update(jobContext || '').digest('hex')}]`;
  const sha = env.GITHUB_SHA || 'nosha';
  const homeAny = `${prefix}gradle-home-v1|${os}-${arch}|`;
  const ccAny = `${prefix}gradle-configuration-cache-v1|${os}-${arch}|`;
  return {
    home: { key: `${homeAny}${job}-${sha}`, restoreJob: `${homeAny}${job}-`, restoreAny: homeAny },
    cc: { key: `${ccAny}${job}-${sha}`, restoreJob: `${ccAny}${job}-` },
  };
}

module.exports = { gradleKeys };
