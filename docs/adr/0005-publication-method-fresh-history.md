# 0005. Publication method: fresh, clean history ("v1")

- Status: Accepted
- Date: 2026-12-29
- Deciders: João (owner), Project Lead

## Decision
Publish a sanitised export as a new repository with a single initial commit (tagged v1.0.0 when ready). The private working history (35+ commits, owner-specific scripts, real ids) stays local and is never pushed. No history rewrite, no force-push.

## Consequences
Before the export: remove or generalise the owner's username, test team ids and tailnet hostname (12 files), keep owner-only scripts out of the export, review fixtures, run secret scanning on the export tree.
