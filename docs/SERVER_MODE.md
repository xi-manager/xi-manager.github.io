# Server mode (optional)

XI Manager normally runs **entirely in your browser** with no server (see the README). Server mode is for people who prefer to run their own small server, and it unlocks things a browser alone cannot do:

| | Browser only (default) | Your own server |
|---|---|---|
| Setup | none, open the website | one command |
| Your game login | in each device's browser | on your server only (never in the browser) |
| History snapshots | taken when you open the app | taken every 30 minutes in the background |
| Several devices | each keeps its own history and watch-list | all devices share the same history and watch-list |
| Notifications with the app closed | no | planned (they need a server) |
| Who must you trust | the host of the website | only yourself |

Each person runs their own server. There is no shared server and nobody else can use yours (it asks for your access password).

## Run it (Docker)
```bash
git clone https://github.com/xi-manager/xi-manager.github.io.git
cd xi-manager/server
cp .env.example .env        # edit it: set a long random XIM_ACCESS_PASSWORD
docker compose up -d --build
```
Open http://127.0.0.1:8787, enter the access password, then sign in with your game account.

## Run it (Node.js 22, no Docker)
```bash
cd web && npm ci && npm run build:server && cd ..
XIM_ACCESS_PASSWORD='a-long-random-passphrase' STATIC_DIR=web/dist DATA_DIR=./data node server/server.mjs
```

## Using it from your phone
Phones can only install a web app from an HTTPS address, so put HTTPS in front of the server. Any reverse proxy or tunnel works (Caddy, Cloudflare Tunnel, Tailscale Serve...). The server listens on `127.0.0.1:8787` only; never expose it without the access password.

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `XIM_ACCESS_PASSWORD` | required | Protects your server. |
| `PORT` / `HOST` | 8787 / 127.0.0.1 | Where it listens. |
| `DATA_DIR` | `./data` | Credentials, history, watch-list. Keep it private. |
| `STATIC_DIR` | `web/dist` | The built app (`npm run build:server`). |
| `XIM_PAID_ACTIONS` / `XIM_PAID_DAILY_CAP` | 0 / 20 | X-Coin features and their daily cap. |

## Why this mode exists too
If the game ever stops accepting calls made directly from web pages, the no-server mode would stop working for everybody. Server mode keeps working in that case, because the calls come from your own computer.
