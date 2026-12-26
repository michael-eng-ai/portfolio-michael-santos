import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { companyNavItems } from "@/lib/navigation";
import { products } from "@/lib/products";
import { locales } from "@/lib/site";

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function run() {
  assert.equal(new Set(products.map((product) => product.slug)).size, products.length);

  for (const product of products) {
    assert.match(product.slug, /^[a-z0-9-]+$/);
    assert.ok(existsSync(path.join("public", product.image)), `${product.slug}: image is missing`);
    for (const locale of locales) {
      const { includes, ...text } = product.locales[locale];
      assert.ok(includes.length > 0 && [...includes, ...Object.values(text)].every(Boolean), product.slug);
    }
    if (product.url) {
      assert.match(product.url, /^https:\/\//);
      assert.ok(product.priceUsd, `${product.slug}: on sale without a price`);
    }
  }

  assert.ok(existsSync("app/[locale]/products/page.tsx"));
  for (const locale of locales) {
    assert.ok(companyNavItems(locale).some((item) => item.href === `/${locale}/products`));
  }

  // Products live on the site only: nothing that posts or writes content may read them...
  const automation = [...filesUnder("scripts"), ...filesUnder(".github/workflows"), ...filesUnder("app/api"), "app/feed.xml/route.ts"];
  for (const file of automation) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /lib\/products\b|images\/products\b/, `${file} reads the products`);
  }
  // ...no social draft may link to them, and the page has no LinkedIn link or share button.
  for (const file of [...filesUnder("content/linkedin"), ...filesUnder("content/x")]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /michael\.business\/(?:en|pt)\/products\b/, `${file} links to the products`);
  }
  assert.doesNotMatch(readFileSync("app/[locale]/products/page.tsx", "utf8"), /linkedinUrl|ShareButtons|linkedin\.com/);
  assert.doesNotMatch(JSON.stringify(products), /linkedin/i);

  console.log("products.test.ts: all assertions passed");
}

run();
