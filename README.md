# CI Squared

GitHub Actions runners on Google Cloud: one fresh VM per job, billed per second, with a managed cache. This repository holds what you install; the service itself is hosted.

Anyone can sign up. We approve each new organization before it can connect GitHub and run jobs, and email you when it is approved.

## Install the CLI

```sh
curl -fsSLo install-cisq.sh https://raw.githubusercontent.com/strise/cisquared/main/install.sh && sh install-cisq.sh
```

macOS and Linux, amd64 and arm64. It installs `cisq` to `~/.local/bin` (`CISQ_BIN_DIR` changes that,
`CISQ_VERSION=v0.1.0` pins a release) after checking it against the release's `SHA256SUMS`.

## Set up runners

```sh
cisq login                                # approve once in the browser
cisq org create acme --mode hosted        # shows the terms and asks you to accept them
cisq github connect --org acme            # prints the GitHub App install link and waits
cisq billing card --org acme              # prints a Stripe link to save a card; nothing is charged
cisq doctor --org acme                    # checks every step
```

`org create` needs an administrator of the GitHub organization. A new organization waits for our approval:
until then `github connect` and `billing card` answer that it is waiting. `cisq doctor` exits with 5 while your runners
are still being set up; run it again after a minute.

Then name a machine in your workflow:

```yaml
jobs:
  test:
    runs-on: cisq-c4-standard-2-spot      # cisq-<machine-type>[-spot][-disk<GB>]
```

`<machine-type>` is a Google Cloud machine type. A new organization gets trial credit once GitHub is
connected; `cisq billing --org acme` shows the balance. Hosted jobs need a saved card, on trial credit too. Every command takes `-o json` and has stable exit codes, so an
agent can run the setup: a person approves the login and the GitHub App, and accepts the terms, after which the
agent passes `--accept-terms`. See `cisq help`.

An API key works for one organization and expires after 90 days unless you ask for another lifetime, up to 365 days.
`cisq keys create --name ci` makes a read-only one for CI; `cisq keys list` shows when each expires and was last used, and
`cisq keys replace <key-id>` makes its successor.

Runners in your own Google Cloud project are coming soon.

## Actions

| Action | What it does |
|---|---|
| [`strise/cisquared/cache@v1`](cache/README.md) | A drop-in for `actions/cache`, stored in your managed cache |
| [`strise/cisquared/gradle@v1`](gradle/README.md) | Keeps the Gradle user home in your managed cache |

Both also work on GitHub-hosted Linux runners, with `permissions: id-token: write`.

## Releases

- `cli-vX.Y.Z`: the `cisq` CLI.
- `cache-helper-vX.Y.Z`: the helper the actions download, pinned by checksum in `cache/helper.json`.
- `vX.Y.Z`, and `v1` for the newest 1.x: the actions. Pin a commit SHA if you need it never to move.

## Help

Open an issue here for questions and bugs. Report a vulnerability privately under
[Security → Report a vulnerability](https://github.com/strise/cisquared/security/advisories/new), not in an
issue.

The contents of this repository are licensed under [Apache 2.0](LICENSE).
