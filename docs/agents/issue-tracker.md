# Issue tracker: GitHub

Issues and specs for Riff live as GitHub issues in `nam278/riff`. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --repo nam278/riff --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --repo nam278/riff --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --repo nam278/riff --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment <number> --repo nam278/riff --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --repo nam278/riff --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --repo nam278/riff --comment "..."`

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/nam278/riff/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42 --repo nam278/riff` and fall back to `gh issue view 42 --repo nam278/riff`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue in `nam278/riff`.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## The approved design spec

`docs/superpowers/specs/2026-12-01-riff-design.md` predates the tracker and is frozen. `to-tickets` may read it as the source spec; new specs go to GitHub Issues.
