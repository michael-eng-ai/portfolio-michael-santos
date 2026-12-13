#!/usr/bin/env bash
# If a pull request head is behind its base, merge the base in, then mark the
# validate check on the head SHA that will be merged.
#
# Branch protection on main requires the head to be up to date. A status posted
# on the previous SHA does not cover the merge commit created by update-branch,
# so this script posts validate again after the head moves.
#
# Usage: sync-pr-with-base.sh <pr-number> <status-description>
set -euo pipefail

pr="${1:?usage: sync-pr-with-base.sh <pr-number> <status-description>}"
description="${2:?status description is required}"
repo="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
attempts="${SYNC_PR_ATTEMPTS:-8}"
poll_sleep="${SYNC_PR_POLL_SLEEP:-2}"

read_state() {
  gh pr view "$pr" --repo "$repo" --json mergeStateStatus,headRefOid \
    --jq '[.mergeStateStatus, .headRefOid] | @tsv'
}

parse_state() {
  local line="$1"
  line="${line//$'\r'/}"
  line="${line//$'\n'/}"
  status="${line%%$'\t'*}"
  sha="${line#*$'\t'}"
}

update_branch() {
  local output
  if output="$(gh api --method PUT "repos/${repo}/pulls/${pr}/update-branch" 2>&1)"; then
    echo "Updated PR #${pr} with the latest base branch."
    return 0
  fi
  if printf '%s' "$output" | grep -qi "no new commits"; then
    echo "PR #${pr} is already up to date with its base."
    return 0
  fi
  printf '%s\n' "$output" >&2
  return 1
}

mark_status() {
  local sha="$1"
  gh api "repos/${repo}/statuses/${sha}" \
    -f state=success \
    -f context=validate \
    -f description="$description" \
    -f target_url="${GITHUB_SERVER_URL:-https://github.com}/${repo}/actions/runs/${GITHUB_RUN_ID:-0}"
}

parse_state "$(read_state)"
echo "PR #${pr} merge state ${status} at ${sha}."

if [ "$status" = "DIRTY" ]; then
  echo "PR #${pr} conflicts with its base and cannot be auto-merged." >&2
  exit 1
fi

if [ "$status" = "BEHIND" ]; then
  before="$sha"
  update_branch
  attempt=1
  while [ "$attempt" -le "$attempts" ]; do
    parse_state "$(read_state)"
    if [ "$sha" != "$before" ] && [ "$status" != "BEHIND" ] && [ "$status" != "UNKNOWN" ]; then
      break
    fi
    if [ "$attempt" -eq "$attempts" ]; then
      echo "PR #${pr} is still ${status} at ${sha} after updating the branch." >&2
      exit 1
    fi
    sleep "$poll_sleep"
    attempt=$((attempt + 1))
  done
  echo "PR #${pr} is ${status} at ${sha} after updating the branch."
fi

if [ "$status" = "DIRTY" ]; then
  echo "PR #${pr} conflicts with its base and cannot be auto-merged." >&2
  exit 1
fi

mark_status "$sha"
