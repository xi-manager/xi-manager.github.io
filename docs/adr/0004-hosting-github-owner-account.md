# 0004. Hosting: owner's personal GitHub account

- Status: Accepted
- Date: 2026-12-29
- Deciders: João (owner)

## Decision
Public repository under the owner's personal GitHub account (joao-rovers). Free plan features for public repos are enough (Actions, Issues, Discussions, branch protection, private vulnerability reporting). A move to an organisation stays possible later (GitHub transfers keep issues and stars).

## Consequences
The agent token used for the private project must not be reused to publish unless the owner approves a scoped token or he pushes himself. Publishing is an owner-gated action.
