#!/usr/bin/env bash
# Point the worktree at the latest origin/main and keep uncommitted daily
# briefing assets, then detach HEAD.
#
# create-pull-request rebases a new commit onto `base` only when the checked
# out ref is not that base branch. The Daily Trend Briefing job checks out
# main at the start of the run. The LinkedIn delivery-state PR merges during
# the same job, so a branch cut from the original checkout is behind main and
# branch protection rejects it. Detaching at origin/main, with base: main on
# the action, makes the assets commit's parent the main that just moved.
#
# Env:
#   DELIVERY_STATE_PR          Pull request number to wait for, when set.
#   GH_TOKEN / GITHUB_TOKEN    Required only when DELIVERY_STATE_PR is set.
#   BRIEFING_BASE_ATTEMPTS     Polls for the merge (default 10).
#   BRIEFING_BASE_POLL_SLEEP   Seconds between polls (default 2).
set -euo pipefail

base_ref="${BRIEFING_BASE_REF:-origin/main}"
attempts="${BRIEFING_BASE_ATTEMPTS:-10}"
poll_sleep="${BRIEFING_BASE_POLL_SLEEP:-2}"
delivery_pr="${DELIVERY_STATE_PR:-}"
asset_paths=(content/articles public/images/news)

assets_tmp="$(mktemp -d)"
trap 'rm -rf "$assets_tmp"' EXIT

git fetch origin main

if [ -n "$delivery_pr" ] && [ -n "${GH_TOKEN:-${GITHUB_TOKEN:-}}" ]; then
  started="$(git rev-parse HEAD)"
  attempt=1
  while [ "$attempt" -le "$attempts" ]; do
    state="$(gh pr view "$delivery_pr" --json state --jq '.state' 2>/dev/null || echo "")"
    tip="$(git rev-parse "$base_ref")"
    if [ "$state" = "MERGED" ] && [ "$tip" != "$started" ]; then
      echo "origin/main ${tip} includes merged delivery-state PR #${delivery_pr}."
      break
    fi
    if [ "$attempt" -eq "$attempts" ]; then
      echo "::warning::Delivery-state PR #${delivery_pr} is '${state:-unknown}' and ${base_ref} is ${tip}. Assets will still branch from ${base_ref}."
      break
    fi
    sleep "$poll_sleep"
    git fetch origin main
    attempt=$((attempt + 1))
  done
fi

: > "$assets_tmp/files"
git status --porcelain --untracked-files=all -- "${asset_paths[@]}" > "$assets_tmp/status" || true
while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  file="${line:3}"
  if [[ "$file" == *" -> "* ]]; then
    file="${file##* -> }"
  fi
  if [ -e "$file" ]; then
    mkdir -p "$assets_tmp/saved/$(dirname "$file")"
    cp -a "$file" "$assets_tmp/saved/$file"
    printf '%s\n' "$file" >> "$assets_tmp/files"
  fi
done < "$assets_tmp/status"

git reset --hard
git clean -fd -- "${asset_paths[@]}"
git fetch origin main
git checkout --detach --force "$base_ref"

if [ -s "$assets_tmp/files" ]; then
  while IFS= read -r file || [ -n "$file" ]; do
    [ -n "$file" ] || continue
    mkdir -p "$(dirname "$file")"
    cp -a "$assets_tmp/saved/$file" "$file"
  done < "$assets_tmp/files"
fi

if git symbolic-ref -q HEAD >/dev/null; then
  echo "Expected a detached HEAD at ${base_ref} so the assets pull request rebases onto main." >&2
  exit 1
fi

head_sha="$(git rev-parse HEAD)"
base_sha="$(git rev-parse "$base_ref")"
if [ "$head_sha" != "$base_sha" ]; then
  echo "HEAD ${head_sha} is not ${base_ref} (${base_sha})." >&2
  exit 1
fi

echo "Daily briefing assets will branch from ${head_sha} (detached at ${base_ref})."
