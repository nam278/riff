---
name: maintain-product-truth-skill
description: Use when a request creates, updates, reconciles, or questions product truth under docs/product-truth/ — after a product decision changes, after implementation drifts from what the docs claim, or when canonizing a spike or brainstorm into a canonical page. Triggers on a changed behavior, a new or changed feature, a rule, a domain concept, a flow, or reconciling docs against code.
---

# Maintain Product Truth

## What this skill is

A procedure for changing canonical product truth in `docs/product-truth/` **without leaving the tree half-updated**.

## What this skill is not

- **Not the law.** The writing law is `docs/documentation/document-rules.md`; canonical homes and the sync matrix are in `docs/documentation/source-of-truth-model.md`. Read them there; this skill does not restate them.
- **Not the process for unsettled work.** When the truth is not settled, use `/grilling` (or `/grill-with-docs`). When the change needs a spec and a breakdown, use `/to-spec` + `/to-tickets`.
- **Not for technical detail that only matters in code.** Selectors, rAF timing, message shapes and storage keys belong in `docs/product-truth/projects/riff/design-spec.md`, not in the overview or glossary.

## Read first

1. `docs/documentation/document-rules.md` — file shape, metadata, naming, status.
2. `docs/documentation/source-of-truth-model.md` §1 (canonical homes) and §2 (trigger → sync).
3. The closest existing file of the same type, to match depth and voice.

## Procedure

1. **State the change as two sentences.** The old truth and the new truth, each without the word "and". If a sentence needs "and", it is two changes — do them one at a time.
2. **Find every home.** Walk the sync matrix for the changed subject. The canonical home is where the truth is *declared*; the sync set is everywhere it is *restated* or depends on it. Grepping the canonical file alone proves nothing.
3. **Classify each hit:** contradictory (must change) · already correct (confirm, do not touch) · unrelated. Never leave a hit unclassified.
4. **Change the declaring home first**, then the restatements. A term is declared in `glossary.md`; a behavior is declared in `design-spec.md`; scope is declared in `roadmap.md`.

## Three traps

### 1. The meta layer

The READMEs and roadmaps carry counts, status snapshots and link tables that are not "content" and get skipped. If a change adds or removes a surface, a drill mode, or a v1 item, check:

- `docs/product-truth/README.md` §3–§5 (surface table, v1 in/out lists)
- `docs/product-truth/projects/riff/README.md` §3 (domain table) and §5 (status)
- `docs/product-truth/projects/riff/roadmap.md` (status column, "điều kiện xong")
- `docs/README.md` read-path table
- `docs/agents/domain.md` file tree

Grep for the **term**, not only the subject.

### 2. Judgment calls must not be downgraded

When a sentence does not directly contradict the new truth but becomes wrong or undecided *because of* it, it is still in scope. If a relationship table has no row for the new relationship, text-grepping will never find it. Once found, **either change it or write down why you are not changing it.** Do not park it as "uncertain".

### 3. Be honest about what is actually shipped

Documentation that claims more than the code does is worse than no documentation. Before writing `status: current` or "đã ship":

- Check the code path end to end: `lib/` logic + content script + background + side panel + storage.
- If the behavior exists only in one layer, say which layer and use `status: planned` or a "chưa nối" note instead of claiming it shipped.
- Never infer "shipped" from the design spec alone, and never from the feature page you are editing.

## Proof obligations

Do not report this work as done without all three.

1. **Grep evidence for the sync set.** For each changed truth, paste the grep command and output showing no remaining place still asserts the old truth. A grep that returns only files you deliberately left is evidence — say why each was left.
2. **The list of files read and NOT changed.** This makes the search auditable.
3. **Audience review.** Before treating a page as canonized, have someone outside the domain read it and say what they understood.

There is no docs validator in this repo; the grep evidence and audience review are the gate.

## Routing

| Situation | Go to |
| --- | --- |
| Truth not settled; still exploring | `/grilling` (or `/grill-with-docs`) |
| Settled, needs a spec and a breakdown | `/to-spec` + `/to-tickets` |
| Behavior broken and cause unknown | `/diagnosing-bugs` |
| Spike or investigation result | `docs/research/`, then canonize the durable part |
| Technical truth for the extension | `docs/product-truth/projects/riff/design-spec.md` |
| Workflow, gates, agent roles | `AGENTS.md` + `docs/agents/` |
