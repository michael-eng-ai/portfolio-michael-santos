import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const prepareScript = path.join(repoRoot, ".github/scripts/prepare-briefing-assets-base.sh");
const syncScript = path.join(repoRoot, ".github/scripts/sync-pr-with-base.sh");

const tempDirs: string[] = [];

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("prepare-briefing-assets-base.sh", () => {
  it("detaches at the latest origin/main and keeps uncommitted briefing files", () => {
    const root = mkdtempSync(path.join(tmpdir(), "briefing-base-"));
    tempDirs.push(root);
    const origin = path.join(root, "origin.git");
    const work = path.join(root, "work");
    const remoteWork = path.join(root, "remote-work");

    execFileSync("git", ["init", "--bare", "-b", "main", origin]);
    execFileSync("git", ["init", "-b", "main", work]);
    git(work, ["config", "user.email", "test@example.com"]);
    git(work, ["config", "user.name", "Test"]);
    mkdirSync(path.join(work, "content/generated"), { recursive: true });
    writeFileSync(path.join(work, "content/generated/linkedin-news-delivery.json"), "{\"posted\":false}\n");
    writeFileSync(path.join(work, "README.md"), "base\n");
    git(work, ["add", "."]);
    git(work, ["commit", "-m", "base"]);
    git(work, ["remote", "add", "origin", origin]);
    git(work, ["push", "-u", "origin", "main"]);
    const started = git(work, ["rev-parse", "HEAD"]).trim();

    writeFileSync(
      path.join(work, "content/generated/linkedin-news-delivery.json"),
      "{\"posted\":true,\"local\":true}\n",
    );
    mkdirSync(path.join(work, "content/articles"), { recursive: true });
    mkdirSync(path.join(work, "public/images/news"), { recursive: true });
    const article = "{\"tags\":[\"iceberg\"],\"editorialPt\":\"texto\"}\n";
    writeFileSync(path.join(work, "content/articles/daily-trend-briefing.json"), article);
    writeFileSync(path.join(work, "public/images/news/daily-trend-briefing.png"), "png-bytes");

    execFileSync("git", ["clone", origin, remoteWork]);
    git(remoteWork, ["config", "user.email", "test@example.com"]);
    git(remoteWork, ["config", "user.name", "Test"]);
    writeFileSync(
      path.join(remoteWork, "content/generated/linkedin-news-delivery.json"),
      "{\"posted\":true}\n",
    );
    git(remoteWork, ["add", "."]);
    git(remoteWork, ["commit", "-m", "delivery state"]);
    git(remoteWork, ["push", "origin", "main"]);

    execFileSync("bash", [prepareScript], {
      cwd: work,
      env: { ...process.env, DELIVERY_STATE_PR: "", BRIEFING_BASE_POLL_SLEEP: "0" },
    });

    const head = git(work, ["rev-parse", "HEAD"]).trim();
    const originMain = git(work, ["rev-parse", "origin/main"]).trim();
    expect(head).toBe(originMain);
    expect(head).not.toBe(started);
    expect(git(work, ["rev-parse", "--abbrev-ref", "HEAD"]).trim()).toBe("HEAD");
    expect(readFileSync(path.join(work, "content/articles/daily-trend-briefing.json"), "utf8")).toBe(article);
    expect(readFileSync(path.join(work, "public/images/news/daily-trend-briefing.png"), "utf8")).toBe("png-bytes");
    expect(readFileSync(path.join(work, "content/generated/linkedin-news-delivery.json"), "utf8")).toBe(
      "{\"posted\":true}\n",
    );

    git(work, ["add", "content/articles/daily-trend-briefing.json", "public/images/news/daily-trend-briefing.png"]);
    git(work, ["commit", "-m", "assets"]);
    expect(git(work, ["rev-parse", "HEAD^"]).trim()).toBe(originMain);
  });
});

describe("sync-pr-with-base.sh", () => {
  function fakeGh(bin: string, views: string[]): void {
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, "views"), views.join("\n"));
    writeFileSync(path.join(bin, "view-count"), "0");
    writeFileSync(
      path.join(bin, "gh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$GH_FAKE_LOG"
if [[ "$1" == "pr" && "$2" == "view" ]]; then
  count="$(cat "$GH_FAKE_DIR/view-count")"
  echo $((count + 1)) > "$GH_FAKE_DIR/view-count"
  line="$(sed -n "$((count + 1))p" "$GH_FAKE_DIR/views")"
  printf '%s\\n' "$line"
  exit 0
fi
if [[ "$*" == *update-branch* ]]; then
  exit 0
fi
if [[ "$*" == *"/statuses/"* ]]; then
  exit 0
fi
echo "unexpected gh invocation: $*" >&2
exit 1
`,
    );
    execFileSync("chmod", ["+x", path.join(bin, "gh")]);
  }

  it("updates a behind pull request and marks validate on the new head", () => {
    const root = mkdtempSync(path.join(tmpdir(), "sync-pr-"));
    tempDirs.push(root);
    const bin = path.join(root, "bin");
    const log = path.join(root, "gh.log");
    const oldSha = "a".repeat(40);
    const newSha = "b".repeat(40);
    fakeGh(bin, [`BEHIND\t${oldSha}`, `CLEAN\t${newSha}`]);
    writeFileSync(log, "");

    execFileSync("bash", [syncScript, "352", "Validated daily briefing article and image"], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "michael-eng-ai/portfolio-michael-santos",
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_RUN_ID: "49111541284",
        GH_FAKE_LOG: log,
        GH_FAKE_DIR: bin,
        SYNC_PR_POLL_SLEEP: "0",
      },
    });

    const recorded = readFileSync(log, "utf8");
    expect(recorded).toContain("update-branch");
    expect(recorded).toContain(`/statuses/${newSha}`);
    expect(recorded).toContain("context=validate");
    expect(recorded).not.toContain(`/statuses/${oldSha}`);
  });

  it("leaves an up-to-date pull request unmerged into itself and still marks validate", () => {
    const root = mkdtempSync(path.join(tmpdir(), "sync-pr-"));
    tempDirs.push(root);
    const bin = path.join(root, "bin");
    const log = path.join(root, "gh.log");
    const sha = "c".repeat(40);
    fakeGh(bin, [`CLEAN\t${sha}`]);
    writeFileSync(log, "");

    execFileSync("bash", [syncScript, "352", "Validated daily briefing article and image"], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "michael-eng-ai/portfolio-michael-santos",
        GH_FAKE_LOG: log,
        GH_FAKE_DIR: bin,
        SYNC_PR_POLL_SLEEP: "0",
      },
    });

    const recorded = readFileSync(log, "utf8");
    expect(recorded).not.toContain("update-branch");
    expect(recorded).toContain(`/statuses/${sha}`);
  });

  it("refuses a pull request that conflicts with main", () => {
    const root = mkdtempSync(path.join(tmpdir(), "sync-pr-"));
    tempDirs.push(root);
    const bin = path.join(root, "bin");
    const log = path.join(root, "gh.log");
    fakeGh(bin, [`DIRTY\t${"d".repeat(40)}`]);
    writeFileSync(log, "");

    expect(() =>
      execFileSync("bash", [syncScript, "352", "Validated daily briefing article and image"], {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          GITHUB_REPOSITORY: "michael-eng-ai/portfolio-michael-santos",
          GH_FAKE_LOG: log,
          GH_FAKE_DIR: bin,
          SYNC_PR_POLL_SLEEP: "0",
        },
        stdio: "pipe",
      }),
    ).toThrow(/conflicts with its base/);

    expect(readFileSync(log, "utf8")).not.toContain("update-branch");
  });
});
