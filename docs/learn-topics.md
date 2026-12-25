# Adding to the learning wisker

The learning wisker (`/practice/learn-telemetry/`) is a study page. Its subjects are **shelves**, each one JSON file in `public/practice/learn-telemetry/data/`. A shelf holds **groups**, a group holds **topics**. A topic is one record: its teaching panels, a check question and its sources. A topic has as many panels as it needs, from 1 to 20 or more, in any order.

The page reads these files as they are. Nothing about a topic is in the page code, apart from the fixed lists under "What needs a code change".

## Add a topic to an existing shelf

```
npm run learn:new -- maths my-topic-id "My topic title" --group "Scoring one answer"
```

1. That adds a skeleton to `data/maths.json`, in the layout the checker expects. It starts with an `intro` and a `what` panel; `--panels intro,maths,lesson,trap` starts with others. Every placeholder starts with `TODO`.
2. Replace every `TODO`. Copy the tone of a topic you like (`irt` in `maths.json` has the maths, quizzes and voice).
3. `npm run check:learn` until it prints 0 errors. It fails while any `TODO` is left.
4. `npm run dev`, open `/practice/learn-telemetry/`, read the topic through once on a phone-sized window and a wide one.
5. Open a pull request to `main`. CI runs the same check. Merging deploys the public site, so an owner says yes first (see `CLAUDE.md`).

## Add a shelf (a new subject)

```
npm run learn:new -- law gdpr "GDPR" --new-shelf "Law and privacy" --icon "§" --group "Data protection" --blurb "One sentence about the group." --kind regulation
```

This creates `data/law.json` and adds one row to `SHELVES` in `index.html`. That row is the only code edit a new shelf needs.

## What a topic holds

The authoritative list is `schemas/learn-topic.schema.json`; every field has a description there. In short:

| Field | What it is |
|---|---|
| `id` | Unique across all shelves. Lower case letters, digits, hyphens, at most 48 characters. The study connector refuses any other id. |
| `title`, `tagline` | The name and the one line under it. |
| `purpose` | `measure`, `test`, `protect`, `model` or `design`: what a wisker would use it for. |
| `level` | 1 to 7: how mature the measurement is (1 a stated answer, 7 time, teams and the real world). It is not difficulty. |
| `ratings` | Five numbers 1 to 5: ease, signal, data (5 means little data needed), payoff, evidence. The page explains each. |
| `diagram`, `diagramAt` | Which drawing to show (`none` is fine), and the step it explains, such as `what.2`. The drawing joins that step once its text has been read. Without `diagramAt` it joins the `Connected` step, or the last one, of the first panel with steps. |
| `sections` | The teaching panels, in reading order. No kind is compulsory and no order is fixed: add a panel because the reader needs it, never to match another topic. Ids are `intro`, `lesson`, `what`, `why`, `maths`, `wisker`, `design`, `trap`, `recap`, `evidence`, with a number for a second one (`what2`). `intro` says what this is and why you are here, assuming nothing. Each section has `rungs` (the steps inside it). |
| `setup` (on a section) | One or two sentences introducing an outside thing the panel relies on, such as a lesson or an experiment. Shown and read straight after `intro`. See "Outside lessons and scenes". |
| `exampleLabel` (on a rung or an unpack part) | The heading of its example box. Without it the page uses `Why?` when the text opens with `**Why?**`, `In practice` in a `design` section, otherwise `Example`. Set it when none of those is honest (a rule, a caution). |
| `terms` | Definitions for words the topic introduces. `[[term]]` in any text links to them or to `data/glossary.json`. |
| `check` | One question, 3 or 4 options, the index of the right one, and why. |
| `next`, `prereq` | Topic ids to read after and before. They must exist. |
| `sources` | At least one: `id` (`s1`, `s2`), `label`, `url`. Prefer the original paper or the official text. |
| `map` | The learning map. `steps` has one line for each section the topic really has; the checker fails on a missing or a left-over one. |
| `spoken` | `true` turns on the timed reading animation. |

### Changing a topic people have already read

Progress is stored by position (section id, step number, question number). When you add, remove or reorder panels, steps or quiz questions, raise the topic's `rev` by one: the page sets aside anyone's old progress on it and starts that topic fresh. When only the final question changes meaning, raise `check.v` instead. When one quiz question changes, raise its own `v`.

### Text markup

`**bold**`, `[[term]]` (a glossary link), `{{x}}` (a formula variable: shown as a symbol and said by name in the voice), `[s1]` (a sentence mark the voice uses to stay in step). An example inside a rung is `**Why?** the question`, a line break, the example, a line break, `**What it shows:** the point`.

### Outside lessons and scenes

Nothing may be named before it has been explained. The lessons, tools and scenes the topics borrow (the loop-the-loop lesson, the AI readiness check, the product ad with cards and so on) are listed in `data/scenes.json`, each with a one-line description to base a `setup` on and the wording that counts as naming it.

`npm run check:learn` warns when a panel names one that no `setup`, and no `intro` panel, has introduced in that panel or an earlier one, and prints the count. `-- --strict-scenes` turns those warnings into errors. When you borrow something new, add it to `data/scenes.json`.

### How the page leads the reader

The page works out the next step from what is open and read, so a topic of any length and order gets it for free. When everything is quiet, the one next thing glows once: the first panel, its first step, the box under it, the number of the next step (it stays lit until pressed), the drawing beside the step it explains, the next panel (it stays lit and its w leans to the right), the final question, then what to read next. A finished step's number turns into its replay control. Nothing is locked and the reader can jump anywhere. So do not write directions such as "now look at the picture" into the text: the page does that.

### Quizzes (optional)

Each section may carry a `quiz` array of questions (multiple choice, `sort`, `match`, `order`; `build` and `slide` are for formulas and ability lines). Every question needs `a` (how sharply it separates strong from weak, about 0.8 to 1.6) and `b` (how hard it is, about -1.5 easy to +1.5 hard): the page estimates the learner's level from them and picks the next question. Panels in the topic's `quizzes` list gather the questions of the sections they `cover` and show them after the section named in `after`. Both use **section ids** (`what`, `what2`, ...); a section's questions never show unless a panel covers its id, and the checker enforces that.

### Law and standards (`kind: regulation`)

A topic about a law is different: it changes, and it differs by country. Set `"kind": "regulation"` and the checker requires:

- `jurisdiction`: a list from `EU`, `UK`, `US`, `global`.
- `as_of`: the date you last checked the facts against the sources (`YYYY-MM-DD`).
- `review_by`: when to check again. Once this date passes, `check:learn` warns on every run.
- `disclaimer`: for example "Education, not legal advice."

The page does not show `as_of`, `review_by` or `disclaimer` yet. Until it does, also write the disclaimer and the check date into the topic's `use` note, which the page shows beside the title (see `gdpr` in `data/law.json`).

Use official sources (the text of the law, the regulator's guidance). Run `npm run check:learn -- --links` before merging to see whether any source link has moved.

## What needs a code change

These lists are in `index.html` today, so changing one is a code change, not a content change:

- A new **drawing** (`diagram` value).
- A new **purpose**, **rating axis**, **level** or **section kind** (the order and number of sections are content, not code).
- A new kind of **quiz question** (the types are multiple choice, `slide`, `sort`, `build`, `order`, `match`).
- A new **metric** or **event** in the telemetry. The event numbers and the per-topic counters are in `telemetry.js`, and the replay tab reads the same numbers.

## Voice (optional)

Without recordings a topic still reads with the timed reveal. To add recordings, follow the header of `scripts/render-learn-voice.mjs` (needs a Mac with `afconvert`). Clips are named by a hash of the spoken text and listed in `voice/manifest.json`; the checker warns about clips whose topic no longer exists. `node scripts/render-learn-voice.mjs --say draft.json` prints exactly what will be said without recording anything. A section's `setup` is voiced after its `intro`; `exampleLabel` is a heading and is not. Word times come from Kokoro's own phoneme durations; `--retime` recomputes them without touching the audio. All sound goes through `VOICE` in `index.html`, which is silent when the Voice switch is off; the checker fails if the page gains a second source of sound.

## Writing and checking a law topic

The GDPR group (`data/law.json`, 16 topics) was written this way. Repeat it for any law or standard topic.

1. **Draft from the official text, not from memory.** Give the writer the exact legal text, the topic format and one finished topic as the style model, and require every Article, number and date to come from a source it opened.
2. **Have a second reader check it.** A separate session, briefed to assume errors and told to check every factual sentence and every quiz answer against the sources, found 3 to 15 problems in every topic. Typical findings: a rule stated too absolutely, a UK rule written in EU numbering, a quiz answer that was wrong, and a definition copied between topics with the same flaw. When a shared definition is wrong, fix it in every topic.
3. **UK and EU differ, and the UK changed in 2026.** The Data (Use and Access) Act 2025 changed the UK rules in stages (mainly 5 February 2026). Examples found by the checks: the UK dropped Article 6(4) and added Article 8A; it replaced Articles 44 and 45 with 44A and 45A to 45C; and it replaced Article 22 with 22A to 22D. Name both versions wherever they differ.
4. **Open every named case and every amount yourself.** Real organisations and penalties go in only after you have read the regulator's own page for them. Search snippets are not enough.
5. **Read the statute for UK points.** legislation.gov.uk shows each provision with its start date; a provision's "in force" date is part of the fact.
6. Set `review_by` and keep it. These topics go out of date.

## What the check does and does not do

It checks shape (the schema), links between topics, quiz answers, `[[term]]` references, that every shelf in `SHELVES` has a file, and that no `TODO` is left. It cannot tell you whether a topic is true or well written. Read it, and for anything factual open the sources.

This repository is public. Topics must not contain anything private.

## A reader's data

Sidebar, **Your data**: "Export everything" writes one file, `wiskers-learning-<date>.json`, and "Import a file" puts it back. The file is `{ kind: "wiskers-learning", v: 1, saved, state, books, trace }`: `state` is the localStorage save, `trace` is the whole IndexedDB store (`WKT.dump()` / `WKT.restore()`), and `books` is a readable summary that import ignores. Import replaces everything, refuses a damaged file without changing anything, reloads other open tabs so they cannot write their old copy back, and still accepts the older `telemetry-library.json` (which has no trace). Change the shape of either store and you must keep reading old files: raise `v` and convert.

## Version number

The sidebar shows the page's version (`#ver` in `index.html`). Raise it in every release readers would notice: the second number for changes, the first for a rework. v1.0 is the page as it was at commit 187ec1e (24 December 2026); v2.0 is the rework of 25 December. An exported data file records it as `page`.

**v1.0 is kept at `/practice/learn-telemetry/v1/`** so the two can be compared. It is a frozen copy with its own voice clips and its own saved progress (`wk-before-…` keys); do not edit it. Delete the `v1/` folder when nobody needs the comparison.
