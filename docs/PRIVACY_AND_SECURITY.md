# Privacy and security of XI Manager

XI Manager has **no server**. The web app runs in your browser and talks straight to the game (`https://api.xperteleven.com`). That keeps things simple, and it also decides what you are trusting.

## What is stored, and where
Everything is in your browser's own storage on your own device (`localStorage`, keys starting with `xim:`):
- your **game username and password** (the game has no token system: its API takes the username and password on every call, exactly like the official app),
- the active team, a cache of player faces, **history snapshots** of your team (taken when you open the app, at most one per 6 hours), your watch-list, the paid-actions switch and its daily counters, and display preferences (language, theme, ...).

Nothing is sent to the project or to any third party. There is no telemetry, no analytics, no account with us.

## Who sees what
- **The game's server** sees your login and your actions, as with the official app.
- **The host of the web files** (GitHub Pages for the official site, or whoever hosts your copy) sees that you downloaded the page. It does not see your game password: that never leaves the browser except to the game's server.

## What you are trusting
1. **The code you load.** Whoever controls the site you load the app from controls code that can read your password. Use the official site, or build it yourself from a commit you have read ([SELF_HOST.md](SELF_HOST.md)).
2. **Your device and browser profile.** The password is stored readable inside the browser profile. Anyone who can open your unlocked browser or read your profile can read it. Do not use a shared or public computer. *Sign out* in the app removes the stored login, the paid-actions switch, the watch-list and the saved history of your teams from this browser.
3. **The page's own safety.** The app loads no third-party scripts, fonts or trackers, and sets a content-security policy, so a script from somewhere else cannot run in the page.

## Why the site has its own address
The browser keeps each website's data separate by address (origin). The official site lives at its own address, `https://xi-manager.github.io/`, not under a personal `<name>.github.io/` shared with other projects, so no other site can read what the app stores.

## Limits you should know
- **iPhone / iPad:** Safari removes site data of web pages that were not opened for about a week, unless the app is installed to the home screen. Install it, or expect to sign in again.
- The safety rules (price confirmation for X-Coins, daily caps, allow-listed writes) protect **you from mistakes**. Because the code runs on your device, they are not a barrier against someone who controls your device.
- If the game changes the way its API allows browser access, the app may stop working until it is updated.

## Report a problem
See [SECURITY.md](../SECURITY.md).
