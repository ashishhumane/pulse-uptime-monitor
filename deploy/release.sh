#!/usr/bin/env bash
set -euo pipefail
cd "${PULSE_ROOT:-/opt/pulse}"
umask 077
state=.pulse-releases
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || exit 1
prefix=$1
tag=$2
source_file=${3:-compose-$tag.yaml}
[[ $prefix =~ ^ghcr.io/[a-z0-9._/-]+$ && $tag =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]
docker_cmd=(docker)
if [[ ${PULSE_SUDO:-} == 1 ]]; then docker_cmd=(sudo -n docker); fi
stack() {
  "${docker_cmd[@]}" compose -p pulse-production --project-directory "$PWD" \
    --env-file .env.production --env-file "$state/$current.env" -f "$state/$current.yaml" "$@"
}
health() {
  for attempt in {1..15}; do
    if stack exec -T api node -e '
      (async () => {
        for (const endpoint of ["ready","health/workers"]) {
          const response = await new Promise((resolve,reject) =>
            require("node:http").get("http://127.0.0.1:3100/api/"+endpoint,
              {headers:{host:new URL(process.env.PUBLIC_ORIGIN).host},signal:AbortSignal.timeout(4000)},
              resolve).on("error",reject));
          let body = "";
          for await (const chunk of response) body += chunk;
          const data = JSON.parse(body);
          if (response.statusCode !== 200 || !(endpoint==="ready" ? data.checks?.mysql && data.checks?.redis : data.ready))
            process.exit(1);
        }
      })().catch(()=>process.exit(1))' &&
      stack exec -T web wget -q -O /dev/null http://127.0.0.1:8081/health; then return 0; fi
    sleep 2
  done
  return 1
}
if [[ ! -f $state/active ]]; then
  if [[ -f compose.production.yaml ]]; then
    cp compose.production.yaml "$state/local.yaml"
  else
    cp "$source_file" "$state/local.yaml"
  fi
  printf 'IMAGE_PREFIX=pulse-local\nIMAGE_TAG=local\n' > "$state/local.env"
  echo local > "$state/active"
fi
previous=$(cat "$state/active")
[[ $previous != "$tag" ]] || exit 0
if [[ -e $state/$tag.failed ]]; then echo "Blocked failed release $tag" >&2; exit 1; fi
unset IMAGE_TAG IMAGE_PREFIX
current=$tag
cp "$source_file" "$state/$tag.yaml"
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$prefix" "$tag" > "$state/$tag.env"
stack config -q
stack pull mysql redis api migrate web
if stack up -d --no-build --pull never --wait --wait-timeout 420 && health; then
  echo "$tag" > "$state/next"
  mv "$state/next" "$state/active"
  echo "Active release $tag"
  # Keep the previous registry release and the initial local images.
  for file in "$state"/*-*-*.env; do
    [[ -f $file ]] || continue
    old=$(basename "$file" .env)
    [[ $old != "$tag" && $old != "$previous" ]] || continue
    for image in backend migrate web; do
      "${docker_cmd[@]}" image rm "$prefix/$image:$old" >/dev/null 2>&1 || true
    done
    rm -f "$file" "$state/$old.yaml"
  done
else
  touch "$state/$tag.failed"
  echo "Release failed. Restoring $previous without reversing database migrations." >&2
  current=$previous
  if stack up -d --no-deps --no-build --pull never --wait --wait-timeout 300 api monitor notifications web && health; then
    echo "Restored $previous" >&2
  else
    echo "ROLLBACK FAILED. Inspect the database and containers immediately." >&2
  fi
  exit 1
fi
