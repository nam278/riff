# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`docs/product-truth/projects/riff/design-spec.md`** — the approved design truth for v1: terminology, architecture, message contract, loop semantics, storage shape, and non-goals.
- **`docs/product-truth/glossary.md`** — canonical product vocabulary; use it for issue titles, test names, and proposals.
- **`docs/adr/`** — read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo:

```
/
├── docs/
│   ├── adr/                                         ← when decisions are recorded
│   ├── agents/
│   └── product-truth/
│       ├── glossary.md
│       ├── projects/riff/design-spec.md             ← design truth
│       └── flows/drill-loop.md
└── lib/
```

## Use the glossary's vocabulary

When output names a domain concept (issue title, refactor proposal, hypothesis, test name), use the term as defined in the design spec or `docs/product-truth/glossary.md`. In particular: **riff** is one 4–12s segment (target 4–8s), **segment** is the caption-derived sentence, **drill** is one practice mode, **take** is one recording pass, and **repeat-after** is the v1 technique (not simultaneous shadowing). Don't drift to synonyms the spec avoids.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_

The approved design spec is frozen; changing it requires a new issue/spec, not a silent edit. (The v1.1 patch was applied after the 2026-12-01 review; future changes still require an issue/spec.)
