#!/bin/sh
# Installs cisq, the CI Squared CLI, for macOS or Linux on amd64 or arm64:
#
#   curl -fsSLo install-cisq.sh https://raw.githubusercontent.com/strise/cisquared/main/install.sh && sh install-cisq.sh
#
# CISQ_VERSION   release to install, such as v0.1.0 (default: the latest)
# CISQ_BIN_DIR   where to put it (default: ~/.local/bin)
#
# The binary is checked against the release's SHA256SUMS before it is installed.
set -eu

fail() { echo "cisq: $1" >&2; exit 1; }

# In a function, so a download cut short runs nothing.
main() {
  releases=https://github.com/strise/cisquared/releases
  dir=${CISQ_BIN_DIR:-$HOME/.local/bin}
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) fail "unsupported OS $(uname -s)" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=amd64 ;;
    arm64 | aarch64) arch=arm64 ;;
    *) fail "unsupported architecture $(uname -m)" ;;
  esac
  if [ -n "${CISQ_VERSION:-}" ]; then
    from="$releases/download/cli-$CISQ_VERSION"
  else
    from="$releases/latest/download"
  fi
  name="cisq-$os-$arch"
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/cisq.XXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  for file in "$name" SHA256SUMS; do
    curl -fsSL --proto '=https' --retry 3 -o "$tmp/$file" "$from/$file" || fail "could not download $from/$file"
  done
  want=$(awk -v name="$name" '$2 == name { print $1 }' "$tmp/SHA256SUMS")
  [ -n "$want" ] || fail "SHA256SUMS has no entry for $name"
  if command -v sha256sum >/dev/null 2>&1; then
    got=$(sha256sum "$tmp/$name")
  else
    got=$(shasum -a 256 "$tmp/$name")
  fi
  [ "${got%% *}" = "$want" ] || fail "checksum mismatch for $name; nothing was installed"
  mkdir -p "$dir"
  [ ! -d "$dir/cisq" ] || fail "$dir/cisq is a directory"
  # Tried next to its destination first, so a binary that cannot run there never replaces one that can.
  staged=$(mktemp "$dir/.cisq.XXXXXX")
  trap 'rm -rf "$tmp" "$staged"' EXIT
  install -m 0755 "$tmp/$name" "$staged"
  version=$("$staged" version) || fail "the downloaded $name does not run in $dir; nothing was installed"
  mv -f "$staged" "$dir/cisq"
  echo "installed $version to $dir/cisq"
  case ":$PATH:" in
    *":$dir:"*) ;;
    *) echo "add $dir to your PATH to run it as cisq" ;;
  esac
}

main
