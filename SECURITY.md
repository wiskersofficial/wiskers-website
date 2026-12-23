# Security: how this repo stays safe

This repo is **public**, so anyone can read the code. That is fine as long as no secret is in it and the code holds up when someone attacks it.
The site also runs a form that takes strangers' photos, CVs and answers (`/portfolio-creator/`), so the care below matters.

## The one command

```bash
npm run check:security
```

It takes about a second and checks the rules below. CI runs it on every pull request, so a change that weakens a rule cannot merge.
When it fails, it says what is wrong in plain words. A failure means a real hole or a rule someone relaxed: fix the code, do not edit the check.

To also attack the real worker (on your own computer, with a throwaway database; nothing live is touched):

```bash
npm run security:serve                                   # terminal 1
npm run check:security -- --url http://127.0.0.1:8787    # terminal 2
```

## What it protects, and where the rule lives

| Risk | The rule | Where |
|---|---|---|
| A secret ends up in public code | No `.env`, `.dev.vars` or key files committed; no secret-shaped text; a secret scan on every pull request | `.gitignore`, `.github/workflows/secret-scan.yml` |
| A bad file is uploaded to the form | Pictures, PDF, Word, Excel, PowerPoint and plain text only. **No zip files. No old `.doc`/`.xls`/`.ppt`** (they can carry macros). SVGs with scripts are refused. A file is judged by its real bytes, never its name | `sniff` and `ACCEPT` in `src/worker/portfolio.js` |
| Uploads fill the free file store | 8 MB a file, 50 MB a page, the size must be declared up front, abandoned drafts are deleted after 14 days | constants at the top of `portfolio.js` |
| A stranger reads someone else's draft | Every draft has a private token; the server stores only its hash | `owner()` in `portfolio.js` |
| A page is framed, tricked or spied on | `nosniff`, HTTPS-only for 180 days, no framing of the form, no referrer leaks from the form, microphone only on the form | `public/_headers` |
| A stranger's text runs script in the owners' viewer | There is no viewer on this site any more: owners read responses in the wiskers console (Portfolio tab, Responses), behind Cloudflare Access, which shows text as text and serves files sandboxed | repo wiskers-console, `worker/portfolio.js` |
| The study connector is spammed or fed rubbish | No sign-in: a summary is accepted once, only for a code a wiskers page registered; text is capped and no names, addresses or IPs are stored; at most 1,000 new codes a day, so the free database allowance is not used up | `src/worker/study.js` |
| A CI job leaks our secrets | Read-only token, every action pinned to a full commit, no `pull_request_target` (it runs a stranger's code with our secrets) | `.github/workflows/` |

## When you add or change something

1. **New upload type?** Add it to `sniff` and `ACCEPT`, add a case to `scripts/security-check.mjs`, and think about whether an owner opening it could be harmed (macros, scripts, zip bombs).
2. **New API route?** Decide who may call it. Anything that changes data needs a draft token. Add a line to the live API section of `security-check.mjs` that tries it without one.
3. **New page, script or outside host?** Put the page on the strictest rule that works. The form's full policy runs in *report-only* mode: open the form with the browser console open, use the mic (try Chrome and Firefox), and if the console is silent rename `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `public/_headers`.
4. **New action or package?** Pin actions to a commit (`uses: owner/name@<40 letters and digits> # v6`). Dependabot opens a pull request when one needs an update.
5. Run `npm run check:security` before you push.

## CV reading (Workers AI)

When a visitor adds a CV, their browser reads its text and sends only that text to Cloudflare's AI, which picks out roles, education and skills for the visitor to tick. It is **off** (`"CV_READING": "off"` in `wrangler.jsonc`) until an owner switches it on after testing with real CVs.

- **A CV is text a stranger wrote, and so is the AI's answer.** Three guards hold whichever model is used (`sanitizeCvText`, `groundCv`, `cleanCv` in `portfolio.js`, each with checks in `security-check.mjs`): instruction-style sentences are cut out first; anything not actually written in the CV is dropped; a name that does not match the typed name is ignored. The answer only ever pre-fills boxes the visitor confirms, is shown as plain text, and is never run or sent anywhere.
- **The free AI allowance is shared with Parley** (10,000 neurons a day for the whole account). CV reading has a fixed budget of 3,000 a day, a cap per visitor and per draft, and falls back to asking by hand when used up. Never raise the budget without looking at Parley's use in the Cloudflare dashboard.
- **Changing the model or the prompt:** `npm run cv-test:serve`, then `node scripts/cv-test/run.mjs --url http://127.0.0.1:8788 --models <model>`. It scores ten invented CVs (including a hidden "ignore your instructions" attack) and prints the neurons spent. A model must keep 0 invented items and 0 successful attacks. The test uses the real allowance, so run it on a day without a Parley meeting.
- `CV_DEBUG` exists only for that test server. It must never be set in production.
- The vendored PDF reader (`public/portfolio-creator/vendor/pdfjs/`) is Mozilla's PDF.js. Update it by changing the `pdfjs-dist` version in `package.json` and running `npm run vendor:pdfjs`; do not edit the files.

## Reading responses

There is no admin page or admin key on this site. The owners read what people sent in the wiskers console (`console.wiskers.click`, Portfolio tab, Responses), which sits behind Cloudflare Access (signed in by email). That Worker reads this Worker's database (`portfolio-intake`) and file store directly. If you are told to "set `PORTFOLIO_ADMIN_KEY`", that is stale: the secret is no longer used and can be deleted from the Worker.

## If a secret was committed

Deleting it in a new commit does **not** help: this repo is public and the old commit is still readable (and bots copy within minutes).

1. **Revoke or rotate it at the provider first** (Cloudflare, GitHub, wherever it came from). Do this before anything else.
2. Tell the other owner.
3. Then clean up the repo if you want to; the revoked value is harmless by then.

## Reporting a problem

Email hello@wiskers.click. Please do not open a public issue for a security problem.

## What is not covered here

Settings that live outside the code: who is on the Cloudflare and GitHub accounts, two-step sign-in, branch rules, DNS, and Cloudflare Access. They are listed in the workspace's security notes and need an owner.
