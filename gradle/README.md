# CI Squared Gradle cache

Keeps the Gradle user home in your CI Squared managed cache. Pair it with `gradle/actions/setup-gradle`
and turn that action's own caching off:

```yaml
permissions:
  contents: read
  id-token: write # GitHub-hosted runners

steps:
  - uses: actions/checkout@v5
  - uses: actions/setup-java@v5
    with: { distribution: temurin, java-version: 21 }
  - uses: gradle/actions/setup-gradle@v5
    with:
      cache-disabled: true
  - uses: strise/cisquared/gradle@v1
    with:
      cache-encryption-key: ${{ secrets.GRADLE_ENCRYPTION_KEY }} # optional: also caches the configuration cache
  - run: ./gradlew build
```

- Keys follow setup-gradle: `gradle-home-v1|<os>-<arch>|<job>[<matrix hash>]-<sha>`, falling back to the
  newest home of the same job, then of any job. `GRADLE_BUILD_ACTION_CACHE_KEY_PREFIX` prefixes every key.
- The home is saved only on the default branch (override with `cache-read-only`) and only when its files
  changed after a fallback restore.
- With `cache-encryption-key`, `<build-root-directory>/.gradle/configuration-cache` is cached too, restored
  only next to this job's own home.
- The Gradle remote build cache is configured by your build, not here.

Grants, scopes and billing are as for [the cache action](../cache/README.md).
