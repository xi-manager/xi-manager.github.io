# 0006. No prior contact with the game's owners (owner decision)

- Status: Accepted (owner decision; residual risk acknowledged)
- Date: 2026-12-29
- Deciders: João (owner)

## Context
The client talks to the game's public API, discovered by analysing the publicly distributed Android app. There is no published API terms document. The project lead recommended asking the owners first; the owner decided not to.

## Decision
Publish without prior contact, with these mitigations built into the release: honest client identification (User-Agent naming the project, no pretending to be the official app; verified that the server accepts it), a low and capped request rate with caching and polling back-off, read-mostly behaviour, no real-money features (X-Coins, renaming, paid staff blocked in the server), no bundled game assets or texts, a clear not-affiliated disclaimer and a one-line risk notice (third-party clients may be restricted by the game's terms), and a documented way to take the project down quickly if asked. The drafted contact message stays in docs/OPEN_SOURCE_PLAN.md if the owner changes his mind.

## Consequences
The risk of a takedown request or API change is accepted. Revisit if the game's owners get in touch.


## Update 2026-12-29 (ADR 0007)
The no-server app cannot set `User-Agent` (browsers forbid it). The honest identification is now: `Platform: Web`, `App-Version: <semver>`, `X-Client: <name>/<version> (unofficial client; <repo URL>)` and the browser-set `Origin` of the site. The game does not validate these headers.
