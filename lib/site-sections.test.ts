import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { isProfilePath, localePath, locales, siteConfig } from "@/lib/site";

/**
 * The daily briefing, LinkedIn and X scripts build URLs from siteConfig.url and
 * localePath. Links that were already posted must keep opening, so the sections
 * below have to stay where they are.
 */
function collectPostedSections() {
  const sections = new Set<string>();

  for (const directory of ["content/linkedin", "content/x"]) {
    for (const file of readdirSync(directory).filter((name) => name.endsWith(".json"))) {
      const raw = readFileSync(path.join(directory, file), "utf8");
      for (const match of raw.matchAll(/https:\/\/michael\.business\/(?:en|pt)\/([a-z-]+)/g)) {
        sections.add(match[1]);
      }
    }
  }

  return sections;
}

function run() {
  assert.equal(siteConfig.url, "https://michael.business");
  assert.equal(localePath("pt", "/news/demo"), "/pt/news/demo");
  assert.equal(localePath("en", "/articles/demo"), "/en/articles/demo");
  assert.equal(localePath("en", "/projects/demo"), "/en/projects/demo");
  assert.equal(localePath("pt"), "/pt");
  assert.equal(localePath("pt", "/#services"), "/pt#services");

  const sections = collectPostedSections();
  assert.ok(sections.has("articles"), "expected article links in the social drafts");

  for (const section of [...sections, "news", "contact", "michael"]) {
    assert.ok(
      existsSync(path.join("app/[locale]", section, "page.tsx")),
      `posts link to /${section}, but app/[locale]/${section}/page.tsx is missing`,
    );
  }

  for (const section of ["articles", "news", "projects"]) {
    assert.ok(existsSync(path.join("app/[locale]", section, "[slug]", "page.tsx")));
  }

  for (const locale of locales) {
    for (const personal of ["/michael", "/projects", "/projects/demo"]) {
      assert.equal(isProfilePath(localePath(locale, personal)), true, personal);
    }
    for (const company of ["", "/articles", "/articles/demo", "/news", "/radar", "/products", "/contact", "/newsletter"]) {
      assert.equal(isProfilePath(localePath(locale, company)), false, company);
    }
  }

  // The CV was removed. Its old addresses, PDF included, must lead to LinkedIn.
  assert.equal(existsSync("public/resume"), false);
  const nextConfig = readFileSync("next.config.mjs", "utf8");
  assert.ok(nextConfig.includes(`LINKEDIN_PROFILE_URL = "${siteConfig.linkedinUrl}"`));
  for (const source of ["/resume/:path*", "/:locale(en|pt)/resume/:path*"]) {
    assert.match(nextConfig, new RegExp(`source: "${source.replace(/[/()|*]/g, "\\$&")}",\\s+destination: LINKEDIN_PROFILE_URL`));
  }

  console.log("site sections: ok");
}

run();
