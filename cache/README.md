# CI Squared cache

A drop-in for `actions/cache` that stores entries in your CI Squared managed cache.

```yaml
permissions:
  contents: read
  id-token: write # GitHub-hosted runners: the cache grant is exchanged for the job's OIDC token

steps:
  - uses: actions/checkout@v5
  - uses: strise/cisquared/cache@v1
    with:
      path: |
        ~/go/pkg/mod
        ~/.cache/go-build
      key: go-${{ runner.os }}-${{ hashFiles('go.sum') }}
      restore-keys: go-${{ runner.os }}-
```

Linux runners only. The helper needs GNU `tar` and `zstd`, both preinstalled on GitHub's Ubuntu images.

## Where entries live

Each CI Squared organization has its own cache bucket. A job reaches it with a grant scoped to its
repository and ref, and to nothing else:

| Job | Reads | Writes |
|---|---|---|
| push, schedule, dispatch or merge queue on a branch | that branch, then the default branch | that branch |
| `pull_request` and its review events | the pull request, its base branch, the default branch | the pull request |
| any other event, such as `pull_request_target`, `workflow_run`, `issue_comment` or `issues`, and tags | its ref, the default branch | nothing |

On CI Squared runners jobs of such other events read the default branch only.

Branch entries are shared between CI Squared runners and GitHub-hosted runners, so a job that moves
between them keeps its cache.

## How the grant is made

- **CI Squared runners**: the controller delivers a grant with the VM; no permissions are needed.
- **GitHub-hosted and other Linux runners**: the action downloads the `cisquare-cache` helper (checksum
  pinned in `helper.json`), asks GitHub for the job's OIDC token with audience `cisquared`, and posts it
  to `POST /v1/cache/token`. CI Squared checks GitHub's signature, finds your organization from the
  token's `repository_owner_id`, and returns a Cloud Storage token limited to the scopes above on your
  bucket only. A token from a repository outside your organization is refused.

Without `id-token: write`, or for a repository whose organization has no CI Squared cache, the restore
is a miss with a warning and the save is skipped; the job does not fail.

## Billing

Storage is billed per GiB-month of each hour's peak size. Operations and in-region transfer are free.
Entries expire 14 days after they are written.
