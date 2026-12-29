# 0001. Project name

- Status: ACCEPTED 2026-12-29: **XI Manager** (repository `xi-manager`). The owner chose it from a shortlist checked for GitHub clashes (Matchday XI, XI Manager, Mister XI, XI Dugout were all free). "XI Manager" was a working name only (British slang for a football manager).
- Date: 2026-12-29
- Deciders: João (owner), Project Lead
- Requires owner approval: yes (public branding)

## Context
The owner wants a name containing X, Xpert or Eleven, but NOT the official app's name ("Xpert Eleven"). "XI Manager" (working name) clashes with an existing well-known open-source VFX project, and `XiManagerXI` already exists on GitHub. Using "Xpert" is riskier for confusion with the game's trademark; "XI"/"Eleven" are generic football terms.

## Decision
XI Manager. (Earlier text kept below for the record.)

Previous: PENDING. Candidates from the second shortlist: XtraTime (recommended), KickoffXI, Eleven Touch, Elevenses. Previous default (the owner disliked it): XI XI Manager (repo `xi-xi-manager`, package `xi-xi-manager`). Keeps the working-name continuity and carries "XI" (eleven). README subtitle: "an unofficial, self-hosted client for the Xpert Eleven game" (nominative reference only, plus a not-affiliated disclaimer).

## Second shortlist (owner disliked the first): 1 XtraTime, 2 KickoffXI, 3 Eleven Touch, 4 Elevenses

## Options considered
| Option | Pros | Cons |
|---|---|---|
| XI XI Manager | continuity, XI = eleven, free on GitHub (checked 2026-12-29) | "XI Manager" shared with the VFX project (different domain) |
| Eleven Dugout | football flavour, free | new name everywhere |
| Eleven Deck | free, short | weak football link |
| Xpert-something | owner's first idea | closer to the game's trademark: not recommended |

## Consequences
Rename `xi-manager-web`/UI brand strings at release time (one pass). Check the npm and container registry names too.
