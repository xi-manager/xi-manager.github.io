# Hosting your own copy of XI Manager

XI Manager is a set of static files (HTML, JavaScript, CSS, icons). There is no backend to run.

```bash
cd web
npm ci
npm run build
```
`web/dist` is the whole site. Put it on any static host (GitHub Pages, Netlify, Cloudflare Pages, your own nginx/Caddy, a USB stick with `npx serve`).

## Sub-folder or root
- At the root of a domain: nothing to do.
- In a sub-folder (for example `https://you.github.io/xi-manager/`): build with `VITE_BASE=/xi-manager/ npm run build` (on Windows PowerShell: `$env:VITE_BASE='/xi-manager/'; npm run build`).

## GitHub Pages from your own fork
The repository ships a workflow (`.github/workflows/pages.yml`). Fork, then *Settings > Pages > Source: GitHub Actions*, and push to `main`.

## HTTPS
Browsers only allow installing a web app from an HTTPS address (or `localhost`). GitHub Pages, Netlify and Cloudflare Pages give you HTTPS for free.

## Trust
Whoever hosts the files controls the code that sees your game password. Use the official site of this project, or build and host it yourself from a commit you have read. See [PRIVACY_AND_SECURITY.md](PRIVACY_AND_SECURITY.md).
