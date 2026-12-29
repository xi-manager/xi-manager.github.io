# Roadmap

XI Manager 0.1 is a beta. This is what is planned, roughly in order. Every item is also (or will be) a GitHub issue; the ones marked *good first issue* are friendly for a first contribution.

## Next
- **Check on more devices.** iPhone/iPad (Safari), Windows/macOS/Linux, Firefox. Screenshots for the README. *(good first issue: report what you see)*
- **Stronger local storage.** Move the stored data from `localStorage` to IndexedDB, with optional passphrase protection of the login.
- **Backup and restore.** Export/import of history and watch-list as a file (a browser can lose its data; the game only shows "now").
- **Diagnostics page.** What the app sees: build, storage, last calls, whether the game still accepts browser calls.
- **One tab polls.** When several tabs are open, only one talks to the game.
- **Release provenance.** Signed build attestations next to the published checksums.

## Features
- **Notifications with the app closed** (needs a small server: server mode first, optional).
- **Request a team in an official league** (the flow is not verified yet).
- **Acceptable bids on your players**: show the accept button when the game flags a bid as acceptable.
- **"Ready for the match?" checklist** on the next-match card (valid XI, tactics set, substitutions planned).
- **Squad tap opens a short move/swap sheet**; bids as a tab in Market; reordered bid sheet.
- **More languages.** pt-PT and English exist. The commentary dictionary only has pt-PT. *(good first issue: add a language)*
- **Charts**: more of them, colour-blind safe palette.

## Ideas, not promised
- League chat (the game uses a real-time protocol we have not studied).
- Weekly digest card (position change, funds change, form).

Have an idea? Open a *Feature request*.
