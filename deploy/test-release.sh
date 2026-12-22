#!/usr/bin/env bash
set -euo pipefail
for f in deploy/*.sh; do bash -n "$f"; done
export PULSE_ROOT=$(mktemp -d)
trap 'rm -rf "$PULSE_ROOT"' EXIT
export PATH="$PULSE_ROOT:$PATH"
cdroot="$PULSE_ROOT/.pulse-releases"
touch "$PULSE_ROOT/compose.production.yaml"
cat > "$PULSE_ROOT/docker" <<'MOCK'
#!/bin/bash
echo "$*" >> calls
if [[ $* == *" pull "* && ${FAIL:-} == pull ]]; then exit 1; fi
if [[ $* == *" up "* && $* != *--no-deps* && ${FAIL:-} == start ]]; then exit 1; fi
if [[ $* == *" exec "* && $* == *-3-1.env* ]]; then exit 1; fi
exit 0
MOCK
printf '#!/bin/bash\nexit 0\n' > "$PULSE_ROOT/sleep"
chmod +x "$PULSE_ROOT/docker" "$PULSE_ROOT/sleep"
sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
release() { bash deploy/release.sh ghcr.io/example/pulse "$sha-$1-1" compose.production.yaml; }
if FAIL=pull release 1; then exit 1; fi
! grep -q ' up ' "$PULSE_ROOT/calls" || exit 1
if FAIL=start release 1; then exit 1; fi
grep -q 'local.yaml up -d --no-deps' "$PULSE_ROOT/calls"
release 2
if release 3; then exit 1; fi
grep -q '2-1.yaml up -d --no-deps' "$PULSE_ROOT/calls"
[[ $(cat "$cdroot/active") == "$sha-2-1" ]]
if release 3; then exit 1; fi
release 4
[[ $(cat "$cdroot/active") == "$sha-4-1" ]]
[[ -f $cdroot/$sha-2-1.yaml ]]
echo "Release tests passed"
