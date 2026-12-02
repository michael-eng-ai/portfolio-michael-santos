#!/usr/bin/env bash
# Exit 0 = skip this Vercel deploy; exit 1 = build.
# Used so a commit that only updates the LinkedIn news delivery state
# does not trigger a production deployment.
set -u

prev="${VERCEL_GIT_PREVIOUS_SHA:-}"
curr="${VERCEL_GIT_COMMIT_SHA:-HEAD}"

if [[ -z "$prev" ]]; then
  echo "No previous SHA available; running the build."
  exit 1
fi

if ! git cat-file -e "${prev}^{commit}" 2>/dev/null; then
  echo "Previous SHA is not in this clone; running the build."
  exit 1
fi

if git diff --quiet "$prev" "$curr" -- . ':!content/generated/linkedin-news-delivery.json'; then
  echo "Skipping deploy: only content/generated/linkedin-news-delivery.json changed."
  exit 0
fi

echo "Source changes detected; running the build."
exit 1
