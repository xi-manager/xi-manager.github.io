# Security policy

XI Manager is a web app that keeps **one game password** in the browser of each user. Please take that seriously.

## Reporting a vulnerability
Please do **not** open a public issue for a security problem. Use GitHub's private reporting: **Security > Report a vulnerability** on this repository. You will get an answer within a few days; this is a hobby project, so please be patient.

## What counts
Anything that could expose a game password, run code from another origin in the app, make the app spend X-Coins or money without the user's confirmation, send credentials anywhere other than the game's server, or tamper with the hosted site (build workflow, dependencies).

## Good practice for people who use or host it
- Use the official site, or host a build you made yourself from a commit you read. Do not enter your game password into a copy hosted by someone you do not trust.
- Do not use it on a shared or public computer; use *Sign out* when you are done.
- Leave paid actions off unless you want them.
See [docs/PRIVACY_AND_SECURITY.md](docs/PRIVACY_AND_SECURITY.md).
