#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
repo=ashishhumane/pulse-uptime-monitor
head_sha() { git ls-remote --exit-code "https://github.com/$repo.git" refs/heads/main | cut -f1; }
sha=$(head_sha)
[[ $sha =~ ^[a-f0-9]{40}$ ]]
state=.pulse-releases
mkdir -p "$state"
if [[ -f $state/active && $(cat "$state/active") == "$sha"-* ]]; then exit 0; fi
tag=$(curl -fsS --max-time 30 "https://api.github.com/repos/$repo/actions/workflows/release.yml/runs?branch=main&event=push&head_sha=$sha&per_page=1" |
  python3 -c 'import json,sys
for r in json.load(sys.stdin)["workflow_runs"]:
    if r["head_sha"] == sys.argv[1] and r["conclusion"] == "success":
        print("{}-{}-{}".format(r["head_sha"], r["id"], r["run_attempt"]))' "$sha")
[[ -n $tag ]] || { echo "Waiting for successful main build $sha"; exit 0; }
[[ $tag =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]]
file=$(mktemp "$state/compose.XXXXXXXX")
trap 'rm -f "$file"' EXIT
curl -fsS --max-time 30 "https://raw.githubusercontent.com/$repo/$sha/compose.production.yaml" -o "$file"
[[ $(head_sha) == "$sha" ]] || exit 0
PULSE_ROOT="$PWD" PULSE_SUDO=1 bash deploy/release.sh "ghcr.io/$repo" "$tag" "$file"
