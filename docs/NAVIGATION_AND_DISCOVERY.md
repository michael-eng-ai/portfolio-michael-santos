# Navigation And Discovery

## Objective

Make the site easier to enter, easier to explore, and easier to revisit.

## Discovery Principles

- The header should expose the strongest repeat-worthy destinations
- The home page should answer:
  - why this publication matters
  - what proof exists
  - what changed recently
  - why someone should come back
- Every index page should offer a clear next step beyond passive browsing

## Implemented Structure

michael.business has two areas under one domain:

- **Company (Datasanti Insights):** `/`, `/articles`, `/news`, `/radar`, `/newsletter`, `/contact`
- **Michael's personal area:** `/michael`, `/projects`

`isProfilePath` in `lib/site.ts` decides which header is shown. Company facts (legal name, CNPJ, e-mail) live in `lib/company.ts`. Menus live in `lib/navigation.ts`.

### URLs that must not move

LinkedIn and X posts and article bodies link to `/articles/*`, `/news/*` and `/projects/*`. The CV left the site in December 2026: `/resume` and its files redirect to LinkedIn in `next.config.mjs`. The automation builds those links from `siteConfig.url` and `localePath`. If a section ever moves, add a permanent redirect. `lib/site-sections.test.ts` checks that every section used in a post still exists.

## Home Page Content Order

1. Hero with what the company does
2. Services
3. Own AI projects, each with its current stage
4. How we work with AI
5. The company, with legal details
6. Latest articles
7. Newsletter

## Detail Page Continuity

High-intent detail pages now expose a top-of-page continuity block before the main content flow.

That block should:

- show the current content layer clearly
- suggest the best complementary next step
- direct the visitor toward a repeat-worthy asset or conversion surface

## Why The Radar Matters

The `Tech Radar` is not just a side page.

It functions as:

- a repeat-worthy asset
- a differentiator from a normal portfolio
- a higher-retention bridge between content, expertise, and subscription

## Future Discovery Opportunities

- Add a compact "latest update" badge on the radar entry point
- Surface trending tags from news to index pages
- Create topic landing pages for recurring themes such as:
  - lakehouse
  - CDC
  - AI infrastructure
  - platform modernization
