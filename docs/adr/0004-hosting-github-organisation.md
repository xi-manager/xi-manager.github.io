# 0004. Hosting: the GitHub organisation `xi-manager`

- Status: Accepted (replaces the first idea of hosting under the owner's personal account)
- Date: 2026-12-29
- Deciders: João (owner)

## Context
The project needs a neutral public home that is not tied to one person's profile, can have more maintainers later and gives a clean address for the web app.

## Decision
The public repository is `xi-manager/xi-manager.github.io` in the GitHub organisation `xi-manager`. Being the organisation's site repository, the web app is served by GitHub Pages at `https://xi-manager.github.io/`. The Free plan is enough for a public repository (Actions, Pages, Issues, Discussions, rulesets, private vulnerability reporting, secret scanning).

## Consequences
- The owner is the organisation admin; more maintainers can be added later without moving anything.
- Deploys run only from tags `v*` through the `github-pages` environment, which needs the owner's approval.
- Publishing and repository settings are owner-gated actions (see ADR 0005).
