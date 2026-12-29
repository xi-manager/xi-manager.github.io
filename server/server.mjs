// XI Manager BFF: tiny dependency-free Node server.
// - serves the built PWA (app/web/dist)
// - holds the Xpert Eleven credentials server-side (never sent to the browser)
// - proxies /api/x/<path> to https://api.xperteleven.com/api/<path> with an allow-list for writes
// Binds to 127.0.0.1 by default; expose it with `tailscale serve` (HTTPS) rather than opening the port.
import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const UPSTREAM = process.env.XE_UPSTREAM || 'https://api.xperteleven.com/api/';
const STATIC_DIR = process.env.STATIC_DIR || path.resolve(HERE, '../web/dist');
const DATA_DIR = process.env.DATA_DIR || path.resolve(HERE, 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const MAX_BODY = 512 * 1024;

// Honest identification (owner decision, ADR 0006): this is an unofficial web client, not the Android app. The game does not check these two headers.
const CLIENT_VERSION = '0.1.0';
const REPO_URL = 'https://github.com/xi-manager/xi-manager.github.io';
const BASE_HEADERS = { Accept: '*/*', 'Content-Type': 'application/json', 'Api-Protocol': '3', 'App-Version': CLIENT_VERSION, Platform: 'Web', 'User-Agent': `XI-Manager/${CLIENT_VERSION} (unofficial self-hosted client; ${REPO_URL})` };

// Writes the client may do. Anything else (purchases, X-Coins, resign...) is refused.
// Allowed writes: in-game money / free only. NOT allowed (X-Coins, purchases, destructive, unverified): hireStaff, buyTacticsReport,
// evaluate, evaluatePlayer, saveCanvasObjectItems, updateTeam, editTeam, resign, sackPlayer, startSeason, placeBet, verifyGooglePurchase, fb*.
// hireStaff is allowed ONLY when the server's own price list shows cost 0 for the requested period (free trial): see the guard below.
const WRITE_ALLOW = new Set([
  // verified against the real game (2026-12-29, test team)
  'updateTactics', 'updateSquad', 'updateSubstitutions', 'placeBid', 'sellPlayer', 'changeShirtNumber', 'promoteYouth', 'saveYouthAcademy',
  'applyTeam', 'createLeague', 'checkLeagueName', 'searchLeague', 'hireStaff', // hireStaff: free (cost 0) options only, see the guard below
  // read-like POSTs (no state change)
  'transferList', 'transferListCount', 'searchLeague',
  // verified by accident, then deliberately: collects the sponsor pot (in-game money, server-limited to one per period)
  'sponsorActivity',
  // verified 2026-12-29 on the test team: body = JSON array of player ids, costs `trainingCost` (25 000) per player in game money
  'trainPlayer',
  // verified: body = bare integer (notification group id: 500, 310, ...)
  'readNotifications',
  // verified 2026-12-29: public press writes (daily caps below): press {title, content}; pressComment {pressId, text}; kudos?press_id=ID with the id as body
  'press', 'pressComment', 'kudos',
  // verified: body = bare integer game id; costs 35 000 game money; reveals both teams' tactics of that played game
  'buyTacticsReport',
  // verified: body = bare integer transferId; costs `evaluationCost` (game money, 19 250 seen) and reveals confirmed skill, compatibility, special skills
  'evaluate',
  // verified: team name/arena/fanclub (name changes become an application the league admin approves); admin answer for own leagues
  'updateTeam', 'answerTeamNameChange',
  // NOT allowed: direct-offer calls (the game answers DirectTransferNotActive), acceptBid, updateSettings, placeBet
]);
// Daily caps for public writes (per server process, per UTC day): be a good citizen in other players' league.
const PUBLIC_CAPS = { press: 1, pressComment: 10, kudos: 20, applyTeam: 10, createLeague: 2, checkLeagueName: 30, searchLeague: 60 };
const publicCount = new Map();
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const okName = (v) => typeof v === 'string' && v.trim().length >= 3 && v.length <= 40;
function publicAllowed(name) {
  if (!(name in PUBLIC_CAPS)) return true;
  const key = `${name}:${new Date().toISOString().slice(0, 10)}`;
  const n = publicCount.get(key) || 0;
  if (n >= PUBLIC_CAPS[name]) return false;
  publicCount.set(key, n + 1);
  return true;
}

let lastXcoins = null; // X-Coins balance seen in upstream response headers; a drop after a write is logged loudly
const GET_ALLOW = new Set(['betRound', 'bids', 'checkSponsorActivity', 'compareTeams', 'cup', 'economy', 'editTeam', 'fixture', 'gameFull', 'gameLineups', 'lastBetRound', 'lastFive', 'leagueAdmin', 'leagueLog', 'leaguePlayerStats', 'leagueStandings', 'leagueStats', 'listLeagues', 'myLastGames', 'newGames', 'playerForm', 'playerLeagueStats', 'playerProfile', 'pressList', 'shirtNumbers', 'squad', 'staffList', 'staffProfile', 'substitutions', 'tactics', 'teamLog', 'teamMenuItems', 'teamSquad', 'teamStats', 'transfer', 'transferHistory', 'youth']);
const PATH_RE = /^[A-Za-z]{2,40}(\?[A-Za-z0-9_=&.%-]{0,200})?$/;

/** @type {{username?:string,password?:string,userType?:number,activeTeamId?:number}} */
let auth = {};
try { auth = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { /* not logged in yet */ }
// Optional bootstrap for headless dev: XE_USER + XPERT_ELEVEN_PASSWORD (never printed).
if (!auth.password && process.env.XPERT_ELEVEN_PASSWORD) auth = { username: process.env.XE_USER || 'your_username', password: process.env.XPERT_ELEVEN_PASSWORD, userType: 2 };

function saveAuth() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth), { mode: 0o600 });
}
const redact = (s) => (auth.password ? String(s).split(auth.password).join('***') : String(s));

function credHeaders(teamId) {
  const h = { ...BASE_HEADERS, 'User-Id': auth.username, Password: auth.password, 'User-Type': String(auth.userType ?? 2) };
  if (teamId) h['Team-Id'] = String(teamId);
  return h;
}

async function upstream(method, p, { body, teamId, creds = true } = {}) {
  const r = await fetch(UPSTREAM + p, { redirect: 'error', method, headers: creds ? credHeaders(teamId) : BASE_HEADERS, body, signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  const xc = Number(r.headers.get('x-coins'));
  if (Number.isFinite(xc)) { if (lastXcoins !== null && xc < lastXcoins && method === 'POST') console.error(`!! X-COINS DROPPED ${lastXcoins} -> ${xc} after POST ${p.split('?')[0]}`); lastXcoins = xc; }
  return { status: r.status, text, type: r.headers.get('content-type') || 'application/json' };
}

async function upstreamRaw(method, p, { body, teamId } = {}) {
  const r = await fetch(UPSTREAM + p, { redirect: 'error', method, headers: credHeaders(teamId), body, signal: AbortSignal.timeout(20000) });
  await r.arrayBuffer();
  return r;
}

async function sessionInfo() {
  if (!auth.password) return { authenticated: false, teams: [] };
  let teams = [];
  let upstreamError = null;
  try {
    const r = await upstream('GET', 'teams');
    if (r.status === 401) { return { authenticated: false, teams: [] }; }
    let j = null;
    try { j = JSON.parse(r.text); } catch { /* not JSON */ }
    if (r.status >= 200 && r.status < 300 && j && Array.isArray(j.teams)) {
      teams = j.teams.map((t) => ({ id: t.id, name: t.name, leagueId: t.leagueId, leagueName: t.leagueName, logoBaseUrl: t.logoBaseUrl }));
      // only change the active team when the game really answered with a list (never wipe it on a bad answer)
      if (teams.length > 0 && !teams.some((t) => t.id === auth.activeTeamId)) { auth.activeTeamId = teams[0].id; saveAuth(); }
    } else {
      upstreamError = `the game answered HTTP ${r.status} without a team list`;
    }
  } catch (e) {
    const c = e?.cause; const why = c ? ` (${[c.code, c.errno, c.syscall, c.hostname || c.address].filter(Boolean).join(' ')})` : '';
    upstreamError = `cannot reach the game: ${redact(e?.message || e)}${why}`;
  }
  if (upstreamError) console.error(`${new Date().toISOString()} session: ${upstreamError}`);
  return { authenticated: true, username: auth.username, teams, activeTeamId: auth.activeTeamId, ...(upstreamError ? { upstreamError } : {}) };
}

// ---- Compression (gzip for API JSON, brotli/gzip cached for static files) ----------------------
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|manifest\+json)|image\/svg)/;
function encodingOf(req) {
  const ae = String(req?.headers?.['accept-encoding'] || '');
  if (/\bbr\b/.test(ae)) return 'br';
  if (/\bgzip\b/.test(ae)) return 'gzip';
  return null;
}

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  let payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', ...extra };
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const enc = encodingOf(res.req);
  if (enc && buf.length > 1024 && COMPRESSIBLE.test(type) && !headers['Content-Encoding']) {
    payload = zlib.gzipSync(buf, { level: 5 }); // API answers are small; gzip is cheap and 5-10x smaller for JSON
    headers['Content-Encoding'] = 'gzip';
  } else payload = buf;
  headers['Content-Length'] = String(payload.length);
  res.writeHead(status, headers);
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const staticCache = new Map(); // file -> {mtimeMs, raw, br, gzip}
function serveStatic(req, res, pathname) {
  let rel; try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, { error: 'bad path' }); }
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.normalize(path.join(STATIC_DIR, rel));
  if (file !== STATIC_DIR && !file.startsWith(STATIC_DIR + path.sep)) return send(res, 403, { error: 'forbidden' });
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(STATIC_DIR, 'index.html'); // SPA fallback
  if (!fs.existsSync(file)) return send(res, 404, { error: 'web app not built (run npm run build in app/web)' });
  const ext = path.extname(file);
  const type = MIME[ext] || 'application/octet-stream';
  const immutable = /\/assets\//.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache';
  const st = fs.statSync(file);
  let ent = staticCache.get(file);
  if (!ent || ent.mtimeMs !== st.mtimeMs) { ent = { mtimeMs: st.mtimeMs, raw: fs.readFileSync(file) }; staticCache.set(file, ent); }
  const headers = { 'Content-Type': type, 'Cache-Control': immutable, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'" };
  let body = ent.raw;
  const enc = encodingOf(req);
  if (enc && ent.raw.length > 1024 && COMPRESSIBLE.test(type)) {
    if (enc === 'br') { ent.br ??= zlib.brotliCompressSync(ent.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); body = ent.br; }
    else { ent.gzip ??= zlib.gzipSync(ent.raw, { level: 9 }); body = ent.gzip; }
    headers['Content-Encoding'] = enc;
  }
  headers['Content-Length'] = String(body.length);
  res.writeHead(200, headers);
  res.end(body);
}

// ---- Access gate -------------------------------------------------------------------
// When XIM_ACCESS_PASSWORD is set, every /api/* call except /api/gate* needs a signed HttpOnly cookie.
// Mandatory whenever the server is reachable beyond localhost (HOST != 127.0.0.1).
const ACCESS_PW = process.env.XIM_ACCESS_PASSWORD || '';
if (!ACCESS_PW && !['127.0.0.1', 'localhost', '::1'].includes(HOST)) { console.error('Refusing to listen on a non-local HOST without XIM_ACCESS_PASSWORD'); process.exit(1); }
const SECRET_FILE = path.join(DATA_DIR, 'gate.key');
let gateKey;
try { gateKey = fs.readFileSync(SECRET_FILE); } catch { gateKey = crypto.randomBytes(32); try { fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(SECRET_FILE, gateKey, { mode: 0o600 }); } catch { /* memory only */ } }
const sign = (v) => crypto.createHmac('sha256', gateKey).update(v + '|' + crypto.createHash('sha256').update(ACCESS_PW).digest('hex')).digest('hex'); // a new access password invalidates old cookies
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const COOKIE = 'xim_gate';
function gateOk(req) {
  if (!ACCESS_PW) return true;
  const m = /(?:^|;\s*)xim_gate=([0-9]+)\.([0-9a-f]{64})/.exec(req.headers.cookie || '');
  return !!m && safeEq(sign('v1.' + m[1]), m[2]) && Date.now() - Number(m[1]) < 30 * 24 * 3600 * 1000;
}
const attempts = new Map(); // ip -> [timestamps]
function tooMany(ip) { const now = Date.now(); const a = (attempts.get(ip) || []).filter((t) => now - t < 60000); attempts.set(ip, a); return a.length >= 5; }

// ---- Paid actions (X-Coins) -----------------------------------------------------------------
// OFF by default. Turn on with XIM_PAID_ACTIONS=1 on the server. Every paid call must carry `X-Confirm-Spend: <exact price>`,
// the price is read from the game, the daily total is capped (XIM_paidCap(), default 20 X-Coins) and every spend is logged.
// Switch: the environment forces it ON (XIM_PAID_ACTIONS=1); otherwise the owner turns it on in Definições (saved in DATA_DIR/paid.json).
const PAID_FILE = path.join(DATA_DIR, 'paid.json');
let paidCfg = { enabled: false, dailyCap: Number(process.env.XIM_PAID_DAILY_CAP || 20) };
try { paidCfg = { ...paidCfg, ...JSON.parse(fs.readFileSync(PAID_FILE, 'utf8')) }; } catch { /* default: off */ }
const PAID_FORCED = process.env.XIM_PAID_ACTIONS === '1';
const paidEnabled = () => PAID_FORCED || paidCfg.enabled === true;
const paidCap = () => (process.env.XIM_PAID_DAILY_CAP ? Number(process.env.XIM_PAID_DAILY_CAP) : Number(paidCfg.dailyCap) || 20);
function savePaidCfg() { try { fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(PAID_FILE, JSON.stringify(paidCfg), { mode: 0o600 }); } catch { /* memory only */ } }
const spentToday = new Map(); // yyyy-mm-dd -> X-Coins
const dayKey = () => new Date().toISOString().slice(0, 10);
let walletCache = { at: 0, xcoins: null, econ: null };
async function wallet(force = false) {
  if (!force && Date.now() - walletCache.at < 15000) return walletCache;
  const r = await upstreamRaw('GET', 'economy', { teamId: auth.activeTeamId });
  const xc = Number(r.headers.get('x-coins')); const ec = Number(r.headers.get('team-econ'));
  walletCache = { at: Date.now(), xcoins: Number.isFinite(xc) ? xc : null, econ: Number.isFinite(ec) ? ec : null };
  return walletCache;
}

// ---- Face descriptors ------------------------------------------------------------------
// The game stores each player's face as a heavy SVG bundle (~700 KB). We only keep the light part (colours + style ids)
// and draw our own faces in the client. Cached in memory and in DATA_DIR/faces.json; at most 2 upstream fetches at a time.
const FACES_FILE = path.join(DATA_DIR, 'faces.json');
let faces = {};
try { faces = JSON.parse(fs.readFileSync(FACES_FILE, 'utf8')); } catch { /* empty */ }
let facesDirty = false;
setInterval(() => { if (facesDirty) { facesDirty = false; try { fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(FACES_FILE, JSON.stringify(faces)); } catch { /* ignore */ } } }, 30000).unref();
let faceActive = 0; const faceWaiters = []; const faceFail = new Map(); // playerId -> retry-after ms (negative cache)
const faceSlot = () => new Promise((res) => { const go = () => { faceActive++; res(); }; if (faceActive < 2) go(); else faceWaiters.push(go); });
const faceDone = () => { faceActive--; const n = faceWaiters.shift(); if (n) n(); };
const faceInflight = new Map();
async function faceFor(playerId) {
  const key = String(playerId);
  if (faces[key]) return faces[key];
  if ((faceFail.get(playerId) || 0) > Date.now()) return null; // failed recently: do not hammer the game
  if (faceWaiters.length > 20) return null; // queue is full: answer fast, the client retries later
  if (faceInflight.has(key)) return faceInflight.get(key);
  const job = (async () => {
    await faceSlot();
    try {
      const r = await upstream('GET', `canvasObject?type=4&player_id=${playerId}`, { teamId: auth.activeTeamId });
      if (r.status !== 200) { faceFail.set(playerId, Date.now() + 10 * 60 * 1000); return null; }
      const j = JSON.parse(r.text);
      const out = { items: (j.items || []).map((it) => ({ type: it.type, id: it.id, rgb: it.colors && it.colors[0] ? [it.colors[0].r, it.colors[0].g, it.colors[0].b] : null })) };
      faces[key] = out; facesDirty = true;
      return out;
    } catch { faceFail.set(playerId, Date.now() + 2 * 60 * 1000); return null; } finally { faceDone(); faceInflight.delete(key); }
  })();
  faceInflight.set(key, job);
  return job;
}

// ---- Face editor (free options only) -------------------------------------------------------
// GET  /api/face/options?player_id=ID -> {playerId, items:[{type,id,colorId,rgb}], groups:[{type,name,items:[{id,cost,unlocked}]}], colors:[{id,r,g,b}]}
// POST /api/face/save {playerId, items:[{type,id,colorId?}]} -> builds the upstream saveCanvasObjectItems body itself.
// Free options always work; a PAID option (X-Coins) needs the paid switch, the exact price in X-Confirm-Spend and the daily cap (same as the canvas editor). The client never sends the raw upstream model.
const FACE_TYPES = new Set([11, 12, 13, 14, 15, 16, 17]);
const optCache = new Map(); // playerId -> {at, info}
async function canvasInfo(playerId, fresh = false) {
  const hit = optCache.get(playerId);
  if (!fresh && hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.info;
  await faceSlot();
  try {
    const r = await upstream('GET', `canvasObject?type=4&player_id=${playerId}`, { teamId: auth.activeTeamId });
    if (r.status !== 200) return null;
    const info = JSON.parse(r.text);
    optCache.set(playerId, { at: Date.now(), info });
    if (optCache.size > 12) optCache.delete(optCache.keys().next().value);
    return info;
  } catch { return null; } finally { faceDone(); }
}
const lightOptions = (playerId, info) => ({
  playerId,
  items: (info.items || []).map((it) => ({ type: it.type, id: it.id, colorId: it.colors?.[0]?.id ?? null, rgb: it.colors?.[0] ? [it.colors[0].r, it.colors[0].g, it.colors[0].b] : null })),
  groups: (info.svgObjects?.groups || []).map((g) => ({ type: g.id, name: g.name, colorIds: Array.isArray(g.colorIds) ? g.colorIds : [], items: (g.items || []).map((i) => ({ id: i.id, cost: i.cost, unlocked: i.unlocked })) })),
  colors: (info.svgObjects?.colors || []).map((c) => ({ id: c.id, r: c.r, g: c.g, b: c.b })),
});

// ---- Team canvas editor: shield (type 1) and kits (type 2 / 3) ---------------------------------
// GET  /api/canvas/options?type=1|2|3 -> {type, items:[{type,id,colorId,rgb}], groups:[{type,name,colorIds,items:[{id,cost,unlocked}]}], colors:[{id,r,g,b}]}
// POST /api/canvas/save {type, items:[{type,id,colorId?}]}
// Free options (cost 0, or already unlocked) always work. Newly unlocking a PAID item spends X-Coins: only with XIM_PAID_ACTIONS=1,
// the exact total in `X-Confirm-Spend`, and inside the daily cap. The client never sends the raw upstream model.
const CANVAS_TYPES = new Set([1, 2, 3]);
const canvasCache = new Map();
async function teamCanvas(type, fresh = false) {
  const key = `${auth.activeTeamId}:${type}`;
  const hit = canvasCache.get(key);
  if (!fresh && hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.info;
  await faceSlot();
  try {
    const r = await upstream('GET', `canvasObject?type=${type}`, { teamId: auth.activeTeamId });
    if (r.status !== 200) return null;
    const info = JSON.parse(r.text);
    canvasCache.set(key, { at: Date.now(), info });
    if (canvasCache.size > 6) canvasCache.delete(canvasCache.keys().next().value);
    return info;
  } catch { return null; } finally { faceDone(); }
}

// ---- Local history (snapshots) and watchlist ---------------------------------------------------
// The game only shows "now". The server keeps one snapshot of the active team at most every 6 hours (3 calls) so the app can
// draw trends later. Files: DATA_DIR/history/<teamId>.json (last 400 entries), DATA_DIR/watchlist.json.
const HIST_DIR = path.join(DATA_DIR, 'history');
const WATCH_FILE = path.join(DATA_DIR, 'watchlist.json');
const histFile = (team) => path.join(HIST_DIR, `${Number(team)}.json`);
function readSeries(team) { try { return JSON.parse(fs.readFileSync(histFile(team), 'utf8')); } catch { return []; } }
async function takeSnapshot(force = false) {
  if (!auth.password || !auth.activeTeamId) return null;
  const team = auth.activeTeamId; const series = readSeries(team);
  const last = series[series.length - 1];
  if (!force && last && Date.now() - last.at < 6 * 3600 * 1000) return last;
  const get = async (p) => { try { const r = await upstream('GET', p, { teamId: team }); return r.status === 200 ? JSON.parse(r.text) : null; } catch { return null; } };
  const [squad, econ] = await Promise.all([get('squad'), get('economy')]);
  if (!squad || !Array.isArray(squad.playerList) || !econ) return null;
  const entry = {
    at: Date.now(), day: new Date().toISOString().slice(0, 10), funds: econ.balance, bids: econ.bids,
    players: squad.playerList.map((p) => ({ id: p.playerId, n: p.name?.fullName, age: p.age, skill: p.skill, form: p.form, slot: p.lineupPosition?.id, pos: p.prefPlayPosition?.id })),
  };
  series.push(entry);
  try { fs.mkdirSync(HIST_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(histFile(team), JSON.stringify(series.slice(-400)), { mode: 0o600 }); } catch { /* memory only */ }
  return entry;
}
setInterval(() => { takeSnapshot().catch(() => undefined); }, 30 * 60 * 1000).unref();
setTimeout(() => { takeSnapshot().catch(() => undefined); }, 60 * 1000).unref();

// ---- Diagnostics (behind the access gate): GET /api/diag --------------------------------------
const recent = []; // last requests: {t, m, p, s, ms}
let lagLast = 0; let lagMax = 0; let lagT0 = Date.now();
setInterval(() => { const now = Date.now(); lagLast = Math.max(0, now - lagT0 - 500); lagMax = Math.max(lagMax, lagLast); lagT0 = now; }, 500).unref();
const readNum = (f) => { try { const v = fs.readFileSync(f, 'utf8').trim(); return v === 'max' ? null : Number(v); } catch { return undefined; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return undefined; } };
async function diagnostics() {
  const mu = process.memoryUsage();
  const ev = readText('/sys/fs/cgroup/memory.events') || '';
  const cpuStat = readText('/sys/fs/cgroup/cpu.stat') || '';
  const kv = (txt, k) => { const m = new RegExp(`^${k} (\\d+)`, 'm').exec(txt); return m ? Number(m[1]) : undefined; };
  const out = {
    node: process.version, uptimeSec: Math.round(process.uptime()), build: 'server',
    memoryMB: { rss: Math.round(mu.rss / 1048576), heapUsed: Math.round(mu.heapUsed / 1048576), heapLimit: Math.round(((await import('node:v8')).getHeapStatistics().heap_size_limit) / 1048576) },
    container: { memoryMaxMB: readNum('/sys/fs/cgroup/memory.max') ? Math.round(readNum('/sys/fs/cgroup/memory.max') / 1048576) : null, memoryNowMB: readNum('/sys/fs/cgroup/memory.current') ? Math.round(readNum('/sys/fs/cgroup/memory.current') / 1048576) : null, oomKills: kv(ev, 'oom_kill'), cpuMax: readText('/sys/fs/cgroup/cpu.max'), cpuThrottledPeriods: kv(cpuStat, 'nr_throttled'), cpuPeriods: kv(cpuStat, 'nr_periods') },
    hostLoad: os.loadavg().map((x) => Math.round(x * 100) / 100), cpus: os.cpus().length,
    eventLoopLagMs: { last: lagLast, maxSinceLastDiag: lagMax },
    faceQueue: { active: faceActive, waiting: faceWaiters.length, cached: Object.keys(faces).length },
    recentRequests: recent.slice(-40),
  };
  lagMax = 0;
  if (auth.password) {
    const t = async (p) => { const t0 = Date.now(); try { const r = await upstream('GET', p, { teamId: auth.activeTeamId }); return { status: r.status, ms: Date.now() - t0 }; } catch (e) { const c = e?.cause; return { error: String(e?.message || e).slice(0, 120), cause: c ? [c.code, c.errno, c.syscall, c.hostname || c.address].filter(Boolean).join(' ') : undefined, ms: Date.now() - t0 }; } };
    out.upstream = { teams: await t('teams'), economy: await t('economy'), squad: await t('squad') };
  }
  return out;
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    // Request log (method, path without query, status, ms). Never bodies, headers or credentials.
    if (p.startsWith('/api/')) res.on('finish', () => { const ms = Date.now() - t0; console.log(`${new Date().toISOString()} ${req.method} ${p} ${res.statusCode} ${ms}ms`); recent.push({ t: new Date().toISOString().slice(11, 19), m: req.method, p, s: res.statusCode, ms }); if (recent.length > 120) recent.shift(); });
    // DNS rebinding guard: without an access password only the loopback names are served (a hostile page cannot reach a local server through its own name).
    if (!ACCESS_PW) {
      const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
      if (!['127.0.0.1', 'localhost', '[::1]', ...(process.env.XIM_ALLOWED_HOSTS || process.env.XIM_ALLOWED_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)].includes(host)) return send(res, 403, { error: 'unexpected Host header' });
    }
    // CSRF guard for state-changing calls: same-origin only (Origin header, when present, must match Host).
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const o = req.headers.origin;
      if (o && new URL(o).host !== req.headers.host) return send(res, 403, { error: 'cross-origin blocked' });
    }


    if (p === '/api/gate/status' && req.method === 'GET') return send(res, 200, { required: !!ACCESS_PW, unlocked: gateOk(req) });
    if (p === '/api/gate' && req.method === 'POST') {
      const ip = req.socket.remoteAddress || '?';
      if (tooMany(ip)) return send(res, 429, { error: 'too many attempts, wait a minute' });
      const { password } = JSON.parse((await readBody(req)) || '{}');
      if (ACCESS_PW && !safeEq(password ?? '', ACCESS_PW)) { attempts.get(ip).push(Date.now()); return send(res, 401, { error: 'wrong access password' }); }
      const t = String(Date.now());
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      return send(res, 200, { unlocked: true }, undefined, { 'Set-Cookie': `${COOKIE}=${t}.${sign('v1.' + t)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 24 * 3600}${secure}` });
    }
    if (p.startsWith('/api/') && !gateOk(req)) return send(res, 401, { error: 'locked', locked: true });

    if (p === '/api/session' && req.method === 'GET') return send(res, 200, await sessionInfo());

    if (p === '/api/session/login' && req.method === 'POST') {
      const { username, password } = JSON.parse((await readBody(req)) || '{}');
      if (!username || !password) return send(res, 400, { error: 'username and password required' });
      const r = await fetch(UPSTREAM + 'login', { redirect: 'error', method: 'POST', headers: BASE_HEADERS, body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => ({}));
      if (r.status !== 200 && r.status !== 201) return send(res, 401, { error: 'invalid credentials' });
      auth = { username: j.username || username, password, userType: j.userType ?? 2 };
      saveAuth();
      return send(res, 200, await sessionInfo());
    }
    if (p === '/api/session/logout' && req.method === 'POST') { auth = {}; try { fs.unlinkSync(AUTH_FILE); } catch { /* none */ } return send(res, 200, { authenticated: false, teams: [] }); }
    if (p === '/api/session/team' && req.method === 'POST') {
      const { teamId } = JSON.parse((await readBody(req)) || '{}');
      const info = await sessionInfo();
      if (!info.teams.some((t) => t.id === Number(teamId))) return send(res, 400, { error: 'unknown team' });
      auth.activeTeamId = Number(teamId); saveAuth();
      return send(res, 200, { ...info, activeTeamId: auth.activeTeamId });
    }

    if (p === '/api/history' && req.method === 'GET') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const team = Number(url.searchParams.get('team_id') || auth.activeTeamId);
      if (!Number.isInteger(team) || team <= 0) return send(res, 400, { error: 'bad team_id' });
      if (url.searchParams.get('snapshot') === '1' && team === auth.activeTeamId) await takeSnapshot(true);
      return send(res, 200, { teamId: team, series: readSeries(team) });
    }
    if (p === '/api/watchlist' && req.method === 'GET') {
      let w = { items: [] }; try { w = JSON.parse(fs.readFileSync(WATCH_FILE, 'utf8')); } catch { /* none yet */ }
      return send(res, 200, w);
    }
    if (p === '/api/watchlist' && req.method === 'PUT') {
      const raw = await readBody(req);
      if (raw.length > 40000) return send(res, 413, { error: 'watchlist too large' });
      let w; try { w = JSON.parse(raw); } catch { return send(res, 400, { error: 'bad json' }); }
      if (!w || !Array.isArray(w.items) || w.items.length > 200) return send(res, 400, { error: 'items[] (max 200) required' });
      try { fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(WATCH_FILE, JSON.stringify({ items: w.items }), { mode: 0o600 }); } catch { return send(res, 500, { error: 'cannot save' }); }
      return send(res, 200, { ok: true, count: w.items.length });
    }
    if (p === '/api/diag' && req.method === 'GET') return send(res, 200, await diagnostics());
    if (p === '/api/wallet' && req.method === 'GET') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const w = await wallet(true);
      return send(res, 200, { xcoins: w.xcoins, econ: w.econ, paidActions: paidEnabled(), paidForcedByServer: PAID_FORCED, paidDailyCap: paidCap(), spentToday: spentToday.get(dayKey()) || 0 });
    }
    if (p === '/api/paid/settings' && req.method === 'POST') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const b = JSON.parse((await readBody(req)) || '{}');
      if (typeof b.enabled !== 'boolean') return send(res, 400, { error: 'enabled (boolean) required' });
      if (b.enabled && b.acknowledge !== 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE') return send(res, 428, { error: 'acknowledgement required', acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE' });
      if (PAID_FORCED && !b.enabled) return send(res, 409, { error: 'forced ON by XIM_PAID_ACTIONS=1 in the server environment' });
      paidCfg.enabled = b.enabled;
      if (b.dailyCap !== undefined) { const c = Number(b.dailyCap); if (!Number.isInteger(c) || c < 1 || c > 200) return send(res, 400, { error: 'dailyCap must be 1..200' }); paidCfg.dailyCap = c; }
      savePaidCfg();
      console.log(`${new Date().toISOString()} PAID settings enabled=${paidCfg.enabled} dailyCap=${paidCap()}`);
      return send(res, 200, { paidActions: paidEnabled(), paidForcedByServer: PAID_FORCED, paidDailyCap: paidCap() });
    }
    if (p === '/api/paid/changePlayerName' && req.method === 'POST') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      if (!paidEnabled()) return send(res, 403, { error: 'paid actions are disabled on this server (turn them on in Definições, or set XIM_PAID_ACTIONS=1)' });
      const b = JSON.parse((await readBody(req)) || '{}');
      const pid = Number(b.playerId); const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
      if (!Number.isInteger(pid) || pid <= 0 || name.length < 2 || name.length > 40 || !/^[\p{L}][\p{L}'. -]*$/u.test(name)) return send(res, 400, { error: 'bad playerId or name (2-40 letters)' });
      const pr = await upstream('GET', `playerProfile?player_id=${pid}`, { teamId: auth.activeTeamId });
      let prof; try { prof = JSON.parse(pr.text); } catch { return send(res, 502, { error: 'cannot read the player' }); }
      if (!prof || prof.teamId !== auth.activeTeamId) return send(res, 403, { error: 'only players of the active team can be renamed' });
      if (prof.nameChange !== true) return send(res, 409, { error: 'this player cannot be renamed now' });
      const cost = Number(prof.nameChangeCost);
      if (!Number.isInteger(cost) || cost <= 0 || cost > 50) return send(res, 409, { error: 'unexpected price' });
      if (String(req.headers['x-confirm-spend'] || '') !== String(cost)) return send(res, 428, { error: 'confirmation required', price: cost, xcoins: (await wallet(true)).xcoins });
      const spent = spentToday.get(dayKey()) || 0;
      if (spent + cost > paidCap()) return send(res, 429, { error: `daily X-Coin cap reached (${spent}/${paidCap()})` });
      const before = (await wallet(true)).xcoins;
      const r = await upstream('POST', 'changePlayerName', { body: JSON.stringify({ playerId: pid, name }), teamId: auth.activeTeamId });
      const after = (await wallet(true)).xcoins;
      const delta = before !== null && after !== null ? before - after : 0;
      if (delta > 0) spentToday.set(dayKey(), spent + delta);
      console.log(`${new Date().toISOString()} PAID changePlayerName player=${pid} cost=${delta} X-Coins ${before} -> ${after}`);
      return send(res, r.status, redact(r.text), r.type, { 'X-Spent': String(delta) });
    }
    if (p === '/api/paid/hireStaff' && req.method === 'POST') {
      // Paid staff periods (Economist 9, Analyst 19/35, Team spy 39/69 X-Coins...). Same rules as every paid action: switch on, exact price confirmed, daily cap, logged.
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      if (!paidEnabled()) return send(res, 403, { error: 'paid actions are disabled on this server (turn them on in Definições, or set XIM_PAID_ACTIONS=1)' });
      let b; try { b = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'bad json' }); }
      const sid = Number(b.id); const period = Number(b.period);
      if (!isObj(b) || !Number.isInteger(sid) || sid <= 0 || !Number.isInteger(period) || period <= 0 || period > 365 || Object.keys(b).some((k) => !['id', 'period'].includes(k))) return send(res, 400, { error: 'bad body: {id, period}' });
      const sp = await upstream('GET', `staffProfile?staff_id=${sid}`, { teamId: auth.activeTeamId });
      let prof; try { prof = JSON.parse(sp.text); } catch { return send(res, 502, { error: 'cannot read the staff member' }); }
      const price = (prof.prices || []).find((x) => x.duration === period);
      const cost = Number(price?.cost);
      if (!price || !Number.isInteger(cost) || cost <= 0 || cost > 200) return send(res, 409, { error: 'this option is not a paid one (or it does not exist)' });
      if (typeof prof.name !== 'string' || !prof.name) return send(res, 502, { error: 'the staff member has no name' });
      if (String(req.headers['x-confirm-spend'] || '') !== String(cost)) return send(res, 428, { error: 'confirmation required', price: cost, xcoins: (await wallet(true)).xcoins });
      const spent = spentToday.get(dayKey()) || 0;
      if (spent + cost > paidCap()) return send(res, 429, { error: `daily X-Coin cap reached (${spent}/${paidCap()})` });
      const before = (await wallet(true)).xcoins;
      if (before !== null && before < cost) return send(res, 409, { error: 'not enough X-Coins' });
      const r = await upstream('POST', 'hireStaff', { body: JSON.stringify({ id: sid, name: prof.name, period }), teamId: auth.activeTeamId });
      const after = (await wallet(true)).xcoins;
      const delta = before !== null && after !== null ? before - after : 0;
      if (delta > 0) spentToday.set(dayKey(), spent + delta);
      console.log(`${new Date().toISOString()} PAID hireStaff staff=${sid} period=${period} expected=${cost} cost=${delta} X-Coins ${before} -> ${after}`);
      return send(res, r.status, redact(r.text), r.type, { 'X-Spent': String(delta) });
    }
    if (p === '/api/bet/place' && req.method === 'POST') {
      // Betting uses IN-GAME money (maxBet per round, 100 000 seen), never X-Coins. The client sends only {choices:{gameId: 1|2|3}}; the server
      // reads the round, checks it is open and not already bet, requires every match, and posts the whole model with the choices set (verified 2026-12-29).
      if (!auth.password || !auth.activeTeamId) return send(res, 401, { error: 'not logged in' });
      let b; try { b = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'bad json' }); }
      if (!isObj(b) || !isObj(b.choices) || Object.keys(b).some((k) => !['choices', 'roundId'].includes(k))) return send(res, 400, { error: 'bad body: {choices:{gameId:1|2|3}, roundId}' });
      const br = await upstream('GET', 'betRound', { teamId: auth.activeTeamId });
      let round; try { round = JSON.parse(br.text); } catch { return send(res, 502, { error: 'cannot read the round' }); }
      if (!round || !round.betable || !Array.isArray(round.games) || round.games.length === 0) return send(res, 409, { error: 'betting is not open now' });
      if (b.roundId !== undefined && Number(b.roundId) !== round.betRoundID) return send(res, 409, { error: 'the round changed, reload' });
      if (round.games.some((g) => g.yourBet)) return send(res, 409, { error: 'you already bet on this round' });
      const stake = Number(round.maxBet);
      if (!Number.isInteger(stake) || stake <= 0 || stake > 500000) return send(res, 409, { error: 'unexpected stake' });
      if (String(req.headers['x-confirm-bet'] || '') !== String(stake)) return send(res, 428, { error: 'confirmation required', price: stake });
      for (const g of round.games) {
        const c = b.choices[String(g.gameId)];
        if (![1, 2, 3].includes(c)) return send(res, 400, { error: `choose 1, 2 or 3 for every match (missing ${g.gameId})` });
        g.yourBet = c;
      }
      if (Object.keys(b.choices).length !== round.games.length) return send(res, 400, { error: 'choices for matches that are not in the round' });
      const r = await upstream('POST', 'placeBet', { body: JSON.stringify(round), teamId: auth.activeTeamId });
      console.log(`${new Date().toISOString()} BET round=${round.betRoundID} stake=${stake} games=${round.games.length} status=${r.status}`);
      return send(res, r.status, redact(r.text), r.type);
    }
    if (p === '/api/canvas/options' && req.method === 'GET') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const type = Number(url.searchParams.get('type'));
      if (!CANVAS_TYPES.has(type)) return send(res, 400, { error: 'bad type (1 shield, 2 or 3 kit)' });
      const info = await teamCanvas(type);
      return info ? send(res, 200, { type, ...lightOptions(auth.activeTeamId, info) }, undefined, { 'Cache-Control': 'private, max-age=30' }) : send(res, 404, { error: 'no canvas data' });
    }
    if (p === '/api/canvas/save' && req.method === 'POST') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const b = JSON.parse((await readBody(req)) || '{}');
      const type = Number(b.type);
      if (!CANVAS_TYPES.has(type) || !Array.isArray(b.items) || b.items.length === 0 || b.items.length > 12) return send(res, 400, { error: 'bad request' });
      const info = await teamCanvas(type, true);
      if (!info) return send(res, 404, { error: 'no canvas data' });
      const groups = new Map((info.svgObjects?.groups || []).map((g) => [g.id, g]));
      const palette = new Map((info.svgObjects?.colors || []).map((c) => [c.id, c]));
      const items = (info.items || []).map((it) => ({ ...it }));
      let price = 0;
      for (const ch of b.items) {
        const gt = Number(ch.type); const sid = Number(ch.id);
        const g = groups.get(gt); const opt = g?.items?.find((i) => i.id === sid);
        if (!g || !opt) return send(res, 400, { error: `unknown option ${gt}/${sid}` });
        const cur0 = items.find((i) => i.type === gt);
        const alreadyThis = cur0 && cur0.id === sid;
        if (opt.cost > 0 && !opt.unlocked && !alreadyThis) price += opt.cost;
        let cur = cur0;
        if (!cur) { cur = { id: sid, colors: [], layer: 0, type: gt, cost: 0, unlocked: true, timestamp: '0001-01-01T00:00:00+01:00' }; items.push(cur); }
        cur.id = sid;
        if (ch.colorId !== undefined && ch.colorId !== null) {
          const cid = Number(ch.colorId); const c = palette.get(cid);
          if (!c || !Array.isArray(g.colorIds) || !g.colorIds.includes(cid)) return send(res, 400, { error: `colour ${cid} is not allowed for this part`, allowed: g.colorIds || [] });
          cur.colors = [c];
        }
      }
      let before = null;
      if (price > 0) {
        if (!paidEnabled()) return send(res, 403, { error: 'this change unlocks paid items (X-Coins); paid actions are disabled on this server', price });
        if (String(req.headers['x-confirm-spend'] || '') !== String(price)) return send(res, 428, { error: 'confirmation required', price, xcoins: (await wallet(true)).xcoins });
        const spent = spentToday.get(dayKey()) || 0;
        if (spent + price > paidCap()) return send(res, 429, { error: `daily X-Coin cap reached (${spent}/${paidCap()})`, price });
        before = (await wallet(true)).xcoins;
      }
      const r = await upstream('POST', 'saveCanvasObjectItems', { body: JSON.stringify({ ...info, svgObjects: null, items }), teamId: auth.activeTeamId });
      canvasCache.delete(`${auth.activeTeamId}:${type}`);
      let delta = 0;
      if (price > 0) {
        const after = (await wallet(true)).xcoins;
        delta = before !== null && after !== null ? before - after : 0;
        if (delta > 0) spentToday.set(dayKey(), (spentToday.get(dayKey()) || 0) + delta);
        console.log(`${new Date().toISOString()} PAID canvas type=${type} expected=${price} cost=${delta} X-Coins ${before} -> ${after}`);
      }
      return send(res, r.status, redact(r.text), r.type, { 'X-Spent': String(delta) });
    }
    if (p === '/api/face/options' && req.method === 'GET') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const id = Number(url.searchParams.get('player_id'));
      if (!Number.isInteger(id) || id <= 0) return send(res, 400, { error: 'bad player_id' });
      const info = await canvasInfo(id);
      return info ? send(res, 200, lightOptions(id, info), undefined, { 'Cache-Control': 'private, max-age=60' }) : send(res, 404, { error: 'no face data' });
    }
    if (p === '/api/face/save' && req.method === 'POST') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const b = JSON.parse((await readBody(req)) || '{}');
      const id = Number(b.playerId);
      if (!Number.isInteger(id) || id <= 0 || !Array.isArray(b.items) || b.items.length === 0 || b.items.length > 7) return send(res, 400, { error: 'bad request' });
      const info = await canvasInfo(id, true);
      if (!info) return send(res, 404, { error: 'no face data' });
      const groups = new Map((info.svgObjects?.groups || []).map((g) => [g.id, g]));
      const palette = new Map((info.svgObjects?.colors || []).map((c) => [c.id, c]));
      const items = (info.items || []).map((it) => ({ ...it }));
      let price = 0;
      for (const ch of b.items) {
        const type = Number(ch.type); const sid = Number(ch.id);
        if (!FACE_TYPES.has(type) || !Number.isInteger(sid) || sid < 0) return send(res, 400, { error: `bad item type/id` });
        const g = groups.get(type); const opt = g?.items?.find((i) => i.id === sid);
        if (!opt) return send(res, 400, { error: `unknown option ${type}/${sid}` });
        let cur = items.find((i) => i.type === type);
        // a paid option (cost > 0, not unlocked yet, not already worn) is bought with X-Coins below, under the same rules as every paid action
        if (opt.cost > 0 && !opt.unlocked && !(cur && cur.id === sid)) price += opt.cost;
        if (!cur) { cur = { id: sid, colors: [], layer: 0, type, cost: 0, unlocked: true, timestamp: '0001-01-01T00:00:00+01:00' }; items.push(cur); }
        cur.id = sid;
        if (ch.colorId !== undefined && ch.colorId !== null) {
          const cid = Number(ch.colorId);
          const c = palette.get(cid);
          if (!c) return send(res, 400, { error: 'unknown colour' });
          // The game only accepts the colours listed for each group (skin, hair, eyes...): anything else is "Wrong color posted".
          if (!Array.isArray(g.colorIds) || !g.colorIds.includes(cid)) return send(res, 400, { error: `colour ${cid} is not allowed for this part (type ${type})`, allowed: g.colorIds || [] });
          cur.colors = [c];
        }
      }
      let before = null;
      if (price > 0) {
        if (!paidEnabled()) return send(res, 403, { error: 'this change unlocks paid items (X-Coins); paid actions are disabled on this server', price });
        if (String(req.headers['x-confirm-spend'] || '') !== String(price)) return send(res, 428, { error: 'confirmation required', price, xcoins: (await wallet(true)).xcoins });
        const spent = spentToday.get(dayKey()) || 0;
        if (spent + price > paidCap()) return send(res, 429, { error: `daily X-Coin cap reached (${spent}/${paidCap()})`, price });
        before = (await wallet(true)).xcoins;
        if (before !== null && before < price) return send(res, 409, { error: 'not enough X-Coins', price });
      }
      const upstreamBody = JSON.stringify({ ...info, svgObjects: null, items });
      const r = await upstream('POST', 'saveCanvasObjectItems', { body: upstreamBody, teamId: auth.activeTeamId });
      optCache.delete(id); delete faces[String(id)]; facesDirty = true;
      let delta = 0;
      if (price > 0) {
        const after = (await wallet(true)).xcoins;
        delta = before !== null && after !== null ? before - after : 0;
        if (delta > 0) spentToday.set(dayKey(), (spentToday.get(dayKey()) || 0) + delta);
        console.log(`${new Date().toISOString()} PAID face player=${id} expected=${price} cost=${delta} X-Coins ${before} -> ${after}`);
      }
      return send(res, r.status, redact(r.text), r.type, { 'X-Spent': String(delta) });
    }
    if (p === '/api/face' && req.method === 'GET') {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const id = Number(url.searchParams.get('player_id'));
      if (!Number.isInteger(id) || id <= 0) return send(res, 400, { error: 'bad player_id' });
      const f = await faceFor(id);
      return f ? send(res, 200, f, undefined, { 'Cache-Control': 'private, max-age=86400' }) : send(res, 404, { error: 'no face' });
    }
    if (p.startsWith('/api/x/')) {
      if (!auth.password) return send(res, 401, { error: 'not logged in' });
      const rest = p.slice('/api/x/'.length) + url.search;
      if (!PATH_RE.test(rest)) return send(res, 400, { error: 'bad path' });
      const name = rest.split('?')[0];
      let body;
      if (req.method === 'POST') {
        if (!WRITE_ALLOW.has(name)) return send(res, 403, { error: `write not allowed: ${name}` });
        body = await readBody(req);
        if (name === 'trainPlayer') {
          let ok = false;
          try { const b = JSON.parse(body || '[]'); ok = Array.isArray(b) && b.length > 0 && b.length <= 18 && b.every((n) => Number.isInteger(n) && n > 0); } catch { ok = false; }
          if (!ok) return send(res, 400, { error: 'trainPlayer expects a JSON array of 1..18 player ids' });
        }
        if (name === 'buyTacticsReport') {
          let ok = false;
          try { const b = JSON.parse(body || ''); ok = Number.isInteger(b) && b > 0; } catch { ok = false; }
          if (!ok) return send(res, 400, { error: 'buyTacticsReport expects a game id (integer)' });
        }
        if (name === 'press' || name === 'pressComment' || name === 'kudos' || name === 'applyTeam' || name === 'createLeague' || name === 'checkLeagueName' || name === 'searchLeague') {
          let ok = false;
          try {
            const b = JSON.parse(body || 'null');
            if (name === 'press') ok = b && typeof b.title === 'string' && b.title.length > 0 && b.title.length <= 120 && typeof b.content === 'string' && b.content.length > 0 && b.content.length <= 4000;
            else if (name === 'pressComment') ok = b && Number.isInteger(b.pressId) && b.pressId > 0 && typeof b.text === 'string' && b.text.length > 0 && b.text.length <= 500;
            else if (name === 'checkLeagueName') ok = typeof b === 'string' && b.trim().length >= 3 && b.length <= 40;
            else if (name === 'searchLeague') ok = isObj(b) && Object.keys(b).length === 1 && ((Number.isInteger(b.id) && b.id > 0) || (typeof b.name === 'string' && b.name.trim().length >= 2 && b.name.length <= 40));
            else if (name === 'createLeague') ok = isObj(b) && okName(b.leagueName) && okName(b.name) && (b.password === undefined || b.password === null || (typeof b.password === 'string' && b.password.length <= 40)) && Object.keys(b).every((k) => ['leagueName', 'name', 'password'].includes(k));
            else if (name === 'applyTeam') ok = isObj(b) && okName(b.name) && [0, 1, 2].includes(b.leagueType) && (b.leagueType === 1 ? b.leagueId === undefined && b.password === undefined : Number.isInteger(b.leagueId) && b.leagueId > 0) && (b.password === undefined || b.password === null || (typeof b.password === 'string' && b.password.length <= 40)) && Object.keys(b).every((k) => ['name', 'leagueId', 'leagueType', 'password'].includes(k));
            else ok = Number.isInteger(b) && b > 0;
          } catch { ok = false; }
          if (!ok) return send(res, 400, { error: `bad body for ${name}` });
          if (!publicAllowed(name)) return send(res, 429, { error: `daily limit reached for ${name} (this client posts at most ${PUBLIC_CAPS[name]} per day)` });
        }
        if (name === 'evaluate') {
          let ok = false;
          try { const b = JSON.parse(body || ''); ok = Number.isInteger(b) && b > 0; } catch { ok = false; }
          if (!ok) return send(res, 400, { error: 'evaluate expects a transfer id (integer)' });
        }
        if (name === 'hireStaff') {
          // Never spend X-Coins: only a cost-0 period; the body is validated strictly and re-built.
          let ok = false;
          try {
            const b = JSON.parse(body || '{}');
            if (isObj(b) && Object.keys(b).every((k) => ['id', 'name', 'period'].includes(k)) && Number.isInteger(b.id) && b.id > 0 && Number.isInteger(b.period) && b.period > 0) {
              const sp = await upstream('GET', `staffProfile?staff_id=${b.id}`, { teamId: auth.activeTeamId });
              const prof = JSON.parse(sp.text);
              const price = (prof.prices || []).find((x) => x.duration === b.period);
              if (price && price.cost === 0 && typeof prof.name === 'string' && prof.name) { ok = true; body = JSON.stringify({ id: b.id, name: prof.name, period: b.period }); }
            }
          } catch { ok = false; }
          if (!ok) return send(res, 403, { error: 'only free (cost 0) staff options are allowed' });
        }
      } else if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
      if (req.method === 'GET' && !GET_ALLOW.has(name)) return send(res, 403, { error: `read not allowed: ${name}` });
      const r = await upstream(req.method, rest, { body, teamId: auth.activeTeamId });
      return send(res, r.status, redact(r.text), r.type);
    }

    if (p.startsWith('/api/')) return send(res, 404, { error: 'not found' });
    return serveStatic(req, res, p);
  } catch (e) {
    return send(res, 500, { error: redact(e?.message || 'server error') });
  }
});

server.listen(PORT, HOST, () => console.log(`xi-manager-bff listening on http://${HOST}:${PORT} (static: ${STATIC_DIR})`));
