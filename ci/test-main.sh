#!/usr/bin/env bash
# Server-side tests for approved public main branches. No deployment or GitHub token.
set -euo pipefail
umask 077
project="${1:-hatcher-relay}"
case "$project" in
  hatcher-relay|agent-skills) ;;
  *) echo 'Choose hatcher-relay or agent-skills' >&2; exit 2 ;;
esac
state="${STATE_DIRECTORY:-${XDG_STATE_HOME:-$HOME/.local/state}/hatcher-checks/$project}"
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || exit 0
url="https://github.com/HatcherLabs/$project.git"
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
sha=$(git ls-remote --exit-code "$url" refs/heads/main | cut -f1)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 2
if [[ -f "$state/passed" && $(cat "$state/passed") == "$sha" ]]; then
  echo "$project $sha already passed"
  exit 0
fi
echo "Checking $project $sha with $(node -v)"
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
git -C "$dir" init -q
git -C "$dir" fetch --quiet --depth=1 --no-tags "$url" refs/heads/main
[[ "$(git -C "$dir" rev-parse FETCH_HEAD)" == "$sha" ]] || { echo 'main moved, retry next poll'; exit 1; }
git -C "$dir" checkout --quiet --detach "$sha"
(
  cd "$dir"
  case "$project" in
    hatcher-relay) node tools/build.mjs --check ;;
    agent-skills) node tools/sync.mjs --check ;;
  esac
  node --test
  if [[ "$project" == 'hatcher-relay' ]]; then
    node relay.mjs preview examples/claude.jsonl --to codex >/dev/null
  else
    node tools/demo.mjs >/dev/null
  fi
)
printf '%s\n' "$sha" > "$state/passed.tmp"
mv "$state/passed.tmp" "$state/passed"
echo "PASS $project $sha"
