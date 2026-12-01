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
│       └── flows/shadowing-loop.md
└── lib/
```

## Use the glossary's vocabulary

When output names a domain concept (issue title, refactor proposal, hypothesis, test name), use the term as defined in the design spec or `docs/product-truth/glossary.md`. In particular: **riff** is one 5–15s segment, **segment** is the caption-derived sentence, **drill** is one practice mode, **attempt** is one recording pass. Don't drift to synonyms the spec avoids.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_

The approved design spec is frozen; changing it requires a new issue/spec, not a silent edit.
