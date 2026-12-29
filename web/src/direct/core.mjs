// XI Manager "virtual server": the logic of the old Node BFF, running inside the browser.
// It answers /api/* requests (see ./install.ts, which intercepts window.fetch) by talking to the game's API directly from the page:
// the game allows cross-origin calls (CORS, verified 2026-12-29). Credentials and caches live in the browser's storage.
// Safety rules are the same as the server's: allow-listed writes with strict bodies, paid actions off by default with exact-price
// confirmation and a daily cap, public-write caps, free-only staff hiring. They protect the owner from mistakes; the owner of the device
// can of course change the code, exactly as with any client-side app.
// @ts-nocheck
export function createCore(opts = {}) {
  const storage = opts.storage;
  const sessionStore = opts.sessionStorage ?? null; // used for the login when the user does NOT want to be remembered (gone when the tab closes)
  const onLogin = opts.onLogin ?? (() => undefined);
  const doFetch = opts.fetch ?? ((...a) => fetch(...a));
  const UPSTREAM = opts.upstream ?? 'https://api.xperteleven.com/api/';
  const CLIENT_NAME = opts.clientName ?? 'XI-Manager';
  const CLIENT_VERSION = opts.version ?? '0.1.0';
  const REPO_URL = opts.repoUrl ?? 'https://github.com/xi-manager/xi-manager.github.io';
  const MAX_BODY = 512 * 1024;
  const DATA_DIR = 'data';
  const KEY = (f) => 'xim:' + f;
  const path = { join: (...a) => a.join('/') };
  const fs = {
    readFileSync: (f) => { const v = storage.getItem(KEY(f)); if (v === null || v === undefined) throw new Error('ENOENT'); return v; },
    writeFileSync: (f, d) => storage.setItem(KEY(f), String(d)),
    mkdirSync: () => undefined,
    unlinkSync: (f) => storage.removeItem(KEY(f)),
    existsSync: (f) => storage.getItem(KEY(f)) !== null,
  };
  function persistedMap(file) {
    const read = () => { try { return JSON.parse(fs.readFileSync(file)); } catch { return {}; } };
    return {
      get: (k) => read()[k],
      set: (k, v) => { const o = read(); const day = k.split(':').pop(); for (const kk of Object.keys(o)) if (!String(kk).includes(String(day)) && Object.keys(o).length > 20) delete o[kk]; o[k] = v; try { fs.writeFileSync(file, JSON.stringify(o)); } catch { /* storage full */ } },
    };
  }
  // Be a good citizen of the game's servers: at most 4 calls at once, and one polite retry when the game says "too many" (429).
  const MAX_PARALLEL = 4;
  let inflightCalls = 0;
  const callQueue = [];
  const callSlot = () => new Promise((res) => { const go = () => { inflightCalls++; res(); }; if (inflightCalls < MAX_PARALLEL) go(); else callQueue.push(go); });
  const callDone = () => { inflightCalls--; const n = callQueue.shift(); if (n) n(); };
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function limitedFetch(url, init) {
    init = { redirect: 'error', ...init }; // the Password header must never follow a redirect to another host
    await callSlot();
    try {
      let r = await doFetch(url, init);
      if (r.status === 429) {
        const wait = Math.min(10, Number(r.headers.get('retry-after')) || 2);
        await sleep(wait * 1000 + Math.floor(Math.random() * 300));
        r = await doFetch(url, init);
      }
      return r;
    } finally { callDone(); }
  }
  const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
  function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    res.result = { status, body: typeof body === 'string' ? body : JSON.stringify(body), type, extra };
  }
  async function readBody(req) {
    const t = req.bodyText ?? '';
    if (t.length > MAX_BODY) throw new Error('body too large');
    return t;
  }
// Honest identification (ADR 0006): this is an unofficial web client, not the Android app. Browsers cannot set User-Agent, so the client says who it is in X-Client; the game also sees our site as the Origin.
  const BASE_HEADERS = { Accept: '*/*', 'Content-Type': 'application/json', 'Api-Protocol': '3', 'App-Version': CLIENT_VERSION, Platform: 'Web', 'X-Client': `${CLIENT_NAME}/${CLIENT_VERSION} (unofficial client; ${REPO_URL})` };
  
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
  const publicCount = persistedMap('data/public-count.json');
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
  // Reads the app is allowed to ask the game for (exact, case-sensitive names). A GET with side effects must never be reachable through a generic path.
  const GET_ALLOW = new Set(['betRound', 'bids', 'checkSponsorActivity', 'compareTeams', 'cup', 'economy', 'editTeam', 'fixture', 'gameFull', 'gameLineups', 'lastBetRound', 'lastFive', 'leagueAdmin', 'leagueLog', 'leaguePlayerStats', 'leagueStandings', 'leagueStats', 'listLeagues', 'myLastGames', 'newGames', 'playerForm', 'playerLeagueStats', 'playerProfile', 'pressList', 'shirtNumbers', 'squad', 'staffList', 'staffProfile', 'substitutions', 'tactics', 'teamLog', 'teamMenuItems', 'teamSquad', 'teamStats', 'transfer', 'transferHistory', 'youth']);
  const PATH_RE = /^[A-Za-z]{2,40}(\?[A-Za-z0-9_=&.%-]{0,200})?$/;
  
  /** @type {{username?:string,password?:string,userType?:number,activeTeamId?:number}} */
  let auth = {};
  try { auth = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { try { auth = JSON.parse(sessionStore?.getItem(KEY(AUTH_FILE)) ?? ''); } catch { /* not logged in yet */ } }
  if (!auth || typeof auth !== 'object' || Array.isArray(auth)) auth = {};
  
  function saveAuth() {
    const text = JSON.stringify(auth);
    try {
      if (auth.remember === false && sessionStore) { sessionStore.setItem(KEY(AUTH_FILE), text); storage.removeItem(KEY(AUTH_FILE)); }
      else { fs.writeFileSync(AUTH_FILE, text); sessionStore?.removeItem(KEY(AUTH_FILE)); }
    } catch { /* storage full or blocked: the login stays in memory for this page */ }
  }
  const redact = (s) => (auth.password ? String(s).split(auth.password).join('***') : String(s));
  
  function credHeaders(teamId) {
    const h = { ...BASE_HEADERS, 'User-Id': auth.username, Password: auth.password, 'User-Type': String(auth.userType ?? 2) };
    if (teamId) h['Team-Id'] = String(teamId);
    return h;
  }
  
  async function upstream(method, p, { body, teamId, creds = true } = {}) {
    const r = await limitedFetch(UPSTREAM + p, { method, headers: creds ? credHeaders(teamId) : BASE_HEADERS, body, signal: AbortSignal.timeout(20000) });
    const text = await r.text();
    const xc = Number(r.headers.get('x-coins'));
    if (Number.isFinite(xc)) { if (lastXcoins !== null && xc < lastXcoins && method === 'POST') console.error(`!! X-COINS DROPPED ${lastXcoins} -> ${xc} after POST ${p.split('?')[0]}`); lastXcoins = xc; }
    return { status: r.status, text, type: r.headers.get('content-type') || 'application/json' };
  }
  
  async function upstreamRaw(method, p, { body, teamId } = {}) {
    const r = await limitedFetch(UPSTREAM + p, { method, headers: credHeaders(teamId), body, signal: AbortSignal.timeout(20000) });
    await r.arrayBuffer();
    return r;
  }
  
  const knownTeams = new Set();
  /** Forget this account on this browser: login, paid switch, history, watch-list (counters of the day stay: they limit what the tool may do). */
  function wipeAccount() {
    for (const f of [AUTH_FILE, PAID_FILE, WATCH_FILE, ...[...knownTeams].map((t) => histFile(t))]) {
      try { fs.unlinkSync(f); } catch { /* none */ }
      try { sessionStore?.removeItem(KEY(f)); } catch { /* none */ }
    }
    auth = {};
    paidCfg = { enabled: false, dailyCap: 20 };
  }
  async function sessionInfo() {
    if (!auth.password) return { authenticated: false, teams: [] };
    let teams = [];
    let upstreamError = null;
    try {
      const r = await upstream('GET', 'teams');
      if (r.status === 401) { wipeAccount(); return { authenticated: false, teams: [] }; } // the game no longer accepts the stored login: drop it
      let j = null;
      try { j = JSON.parse(r.text); } catch { /* not JSON */ }
      if (r.status >= 200 && r.status < 300 && j && Array.isArray(j.teams)) {
        for (const t of j.teams) if (Number.isInteger(t.id)) knownTeams.add(t.id);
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
  
  // ---- Paid actions (X-Coins) -----------------------------------------------------------------
  // OFF by default. Turn on with XIM_PAID_ACTIONS=1 on the server. Every paid call must carry `X-Confirm-Spend: <exact price>`,
  // the price is read from the game, the daily total is capped (XIM_paidCap(), default 20 X-Coins) and every spend is logged.
  // Switch: the environment forces it ON (XIM_PAID_ACTIONS=1); otherwise the owner turns it on in Definições (saved in DATA_DIR/paid.json).
  const PAID_FILE = path.join(DATA_DIR, 'paid.json');
  let paidCfg = { enabled: false, dailyCap: 20 };
  try { paidCfg = { ...paidCfg, ...JSON.parse(fs.readFileSync(PAID_FILE, 'utf8')) }; } catch { /* default: off */ }
  paidCfg.dailyCap = Math.min(200, Math.max(1, Math.floor(Number(paidCfg.dailyCap)) || 20));
  const PAID_FORCED = false; // there is no server environment: the owner switches paid actions on in the app
  const paidEnabled = () => PAID_FORCED || paidCfg.enabled === true;
  const paidCap = () => Number(paidCfg.dailyCap) || 20;
  function savePaidCfg() { try { fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(PAID_FILE, JSON.stringify(paidCfg), { mode: 0o600 }); } catch { /* memory only */ } }
  const spentToday = persistedMap('data/spent.json'); // yyyy-mm-dd -> X-Coins (kept across reloads)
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
  function flushFaces() { if (facesDirty) { facesDirty = false; try { fs.writeFileSync(FACES_FILE, JSON.stringify(faces)); } catch { /* storage full: keep in memory only */ } } }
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
  
  async function handler(req, res) {
    const t0 = Date.now();
    try {
      const url = new URL(req.url, 'http://x');
      const p = url.pathname;
      if (p === '/api/gate/status' && req.method === 'GET') return send(res, 200, { required: false, unlocked: true });
      if (p === '/api/session' && req.method === 'GET') return send(res, 200, await sessionInfo());
  
      if (p === '/api/session/login' && req.method === 'POST') {
        let parsed; try { parsed = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'bad json' }); }
        const { username, password, remember } = parsed;
        if (!username || !password) return send(res, 400, { error: 'username and password required' });
        const r = await limitedFetch(UPSTREAM + 'login', { method: 'POST', headers: BASE_HEADERS, body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(20000) });
        const j = await r.json().catch(() => ({}));
        if (r.status !== 200 && r.status !== 201) return send(res, 401, { error: 'invalid credentials' });
        if (auth.username && auth.username !== (j.username || username)) { paidCfg = { enabled: false, dailyCap: 20 }; savePaidCfg(); } // another account on this browser: never inherit the paid switch
        auth = { username: j.username || username, password, userType: j.userType ?? 2, remember: remember !== false };
        saveAuth();
        try { onLogin(); } catch { /* optional hook */ }
        return send(res, 200, await sessionInfo());
      }
      if (p === '/api/session/logout' && req.method === 'POST') { wipeAccount(); return send(res, 200, { authenticated: false, teams: [] }); }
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
      if (p === '/api/diag' && req.method === 'GET') return send(res, 200, { note: 'no server: this app runs entirely in your browser', mode: 'direct' });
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
        if (before === null) return send(res, 409, { error: 'cannot read the X-Coin balance: nothing was spent' });
        const r = await upstream('POST', 'changePlayerName', { body: JSON.stringify({ playerId: pid, name }), teamId: auth.activeTeamId });
        const after = (await wallet(true)).xcoins;
        const delta = before !== null && after !== null ? before - after : 0;
        { const charged = delta > 0 ? delta : (r.status < 300 ? cost : 0); if (charged > 0) spentToday.set(dayKey(), spent + charged); }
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
        if (before === null) return send(res, 409, { error: 'cannot read the X-Coin balance: nothing was spent' });
        if (before !== null && before < cost) return send(res, 409, { error: 'not enough X-Coins' });
        const r = await upstream('POST', 'hireStaff', { body: JSON.stringify({ id: sid, name: prof.name, period }), teamId: auth.activeTeamId });
        const after = (await wallet(true)).xcoins;
        const delta = before !== null && after !== null ? before - after : 0;
        { const charged = delta > 0 ? delta : (r.status < 300 ? cost : 0); if (charged > 0) spentToday.set(dayKey(), spent + charged); }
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
          if (before === null) return send(res, 409, { error: 'cannot read the X-Coin balance: nothing was spent', price });
        }
        const r = await upstream('POST', 'saveCanvasObjectItems', { body: JSON.stringify({ ...info, svgObjects: null, items }), teamId: auth.activeTeamId });
        canvasCache.delete(`${auth.activeTeamId}:${type}`);
        let delta = 0;
        if (price > 0) {
          const after = (await wallet(true)).xcoins;
          delta = before !== null && after !== null ? before - after : 0;
          { const charged = delta > 0 ? delta : (r.status < 300 ? price : 0); if (charged > 0) spentToday.set(dayKey(), (spentToday.get(dayKey()) || 0) + charged); }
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
          if (before === null) return send(res, 409, { error: 'cannot read the X-Coin balance: nothing was spent', price });
          if (before !== null && before < price) return send(res, 409, { error: 'not enough X-Coins', price });
        }
        const upstreamBody = JSON.stringify({ ...info, svgObjects: null, items });
        const r = await upstream('POST', 'saveCanvasObjectItems', { body: upstreamBody, teamId: auth.activeTeamId });
        optCache.delete(id); delete faces[String(id)]; facesDirty = true;
        let delta = 0;
        if (price > 0) {
          const after = (await wallet(true)).xcoins;
          delta = before !== null && after !== null ? before - after : 0;
          { const charged = delta > 0 ? delta : (r.status < 300 ? price : 0); if (charged > 0) spentToday.set(dayKey(), (spentToday.get(dayKey()) || 0) + charged); }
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
              if (name === 'press') ok = isObj(b) && Object.keys(b).every((k) => ['title', 'content'].includes(k)) && typeof b.title === 'string' && b.title.length > 0 && b.title.length <= 120 && typeof b.content === 'string' && b.content.length > 0 && b.content.length <= 4000;
              else if (name === 'pressComment') ok = isObj(b) && Object.keys(b).every((k) => ['pressId', 'text'].includes(k)) && Number.isInteger(b.pressId) && b.pressId > 0 && typeof b.text === 'string' && b.text.length > 0 && b.text.length <= 500;
              else if (name === 'checkLeagueName') ok = typeof b === 'string' && b.trim().length >= 3 && b.length <= 40;
              else if (name === 'searchLeague') ok = isObj(b) && Object.keys(b).length === 1 && ((Number.isInteger(b.id) && b.id > 0) || (typeof b.name === 'string' && b.name.trim().length >= 2 && b.name.length <= 40));
              else if (name === 'createLeague') ok = isObj(b) && okName(b.leagueName) && okName(b.name) && (b.password === undefined || b.password === null || (typeof b.password === 'string' && b.password.length <= 40)) && Object.keys(b).every((k) => ['leagueName', 'name', 'password'].includes(k));
              else if (name === 'applyTeam') ok = isObj(b) && okName(b.name) && [0, 1, 2].includes(b.leagueType) && (b.leagueType === 1 ? b.leagueId === undefined && b.password === undefined : Number.isInteger(b.leagueId) && b.leagueId > 0) && (b.password === undefined || b.password === null || (typeof b.password === 'string' && b.password.length <= 40)) && Object.keys(b).every((k) => ['name', 'leagueId', 'leagueType', 'password'].includes(k));
              else ok = Number.isInteger(b) && b > 0;
            } catch { ok = false; }
            if (!ok) return send(res, 400, { error: `bad body for ${name}` });
            // forward exactly what was validated (re-serialised), never the original text
            { const b = JSON.parse(body); const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
              body = JSON.stringify(name === 'press' ? pick(b, ['title', 'content']) : name === 'pressComment' ? pick(b, ['pressId', 'text']) : name === 'searchLeague' ? pick(b, ['id', 'name']) : name === 'createLeague' ? pick(b, ['leagueName', 'name', 'password']) : name === 'applyTeam' ? pick(b, ['name', 'leagueId', 'leagueType', 'password']) : b); }
            if (!publicAllowed(name)) return send(res, 429, { error: `daily limit reached for ${name} (this client posts at most ${PUBLIC_CAPS[name]} per day)` });
          }
          if (name === 'evaluate') {
            let ok = false;
            try { const b = JSON.parse(body || ''); ok = Number.isInteger(b) && b > 0; } catch { ok = false; }
            if (!ok) return send(res, 400, { error: 'evaluate expects a transfer id (integer)' });
          }
          if (name === 'hireStaff') {
            // Never spend X-Coins: only a cost-0 period. The body is validated STRICTLY and re-built, so a parser difference (case, duplicate keys) cannot smuggle another period.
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
          if (name === 'placeBid') {
            let b; try { b = JSON.parse(body || ''); } catch { b = null; }
            if (!isObj(b) || !Object.keys(b).every((k) => ['transferId', 'amount'].includes(k)) || !Number.isInteger(b.transferId) || b.transferId <= 0 || !Number.isInteger(b.amount) || b.amount <= 0) return send(res, 400, { error: 'placeBid expects {transferId, amount} (positive integers)' });
            body = JSON.stringify({ transferId: b.transferId, amount: b.amount });
          }
          if (name === 'sellPlayer') {
            let b; try { b = JSON.parse(body || ''); } catch { b = null; }
            if (!isObj(b) || !Object.keys(b).every((k) => ['playerId', 'sellAmount'].includes(k)) || !Number.isInteger(b.playerId) || b.playerId <= 0 || !Number.isInteger(b.sellAmount) || b.sellAmount <= 0) return send(res, 400, { error: 'sellPlayer expects {playerId, sellAmount} (positive integers)' });
            body = JSON.stringify({ playerId: b.playerId, sellAmount: b.sellAmount });
          }
          // the only POST that takes a query string is kudos?press_id=ID; every other body is the only input
          if (rest.includes('?') && name !== 'kudos') return send(res, 400, { error: 'no query string on this call' });
        } else if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
        if (req.method === 'GET' && !GET_ALLOW.has(name)) return send(res, 403, { error: `read not allowed: ${name}` });
        const r = await upstream(req.method, rest, { body, teamId: auth.activeTeamId });
        return send(res, r.status, redact(r.text), r.type);
      }
  
      if (p.startsWith('/api/')) return send(res, 404, { error: 'not found' });
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      return send(res, 500, { error: redact(e?.message || 'server error') });
    }
  }
  

  /** Handles one virtual request. `req` = { method, url ('/api/...?x=y'), headers (lower-case names), bodyText }. Returns { status, body, type, extra }. */
  async function handle(req) {
    const res = { result: null };
    try { await handler(req, res); } catch (e) { send(res, 500, { error: redact(e?.message || 'error') }); }
    return res.result ?? { status: 500, body: JSON.stringify({ error: 'no answer' }), type: 'application/json; charset=utf-8', extra: {} };
  }
  let timers = [];
  /** History snapshots (at most one per 6 h, taken while the app is open) and the face-cache flush. */
  function startBackground() {
    stopBackground();
    timers.push(setInterval(() => { takeSnapshot().catch(() => undefined); }, 30 * 60 * 1000));
    timers.push(setInterval(flushFaces, 30000));
    timers.push(setTimeout(() => { takeSnapshot().catch(() => undefined); }, 20 * 1000));
  }
  function stopBackground() { for (const t of timers) { clearInterval(t); clearTimeout(t); } timers = []; flushFaces(); }
  return { handle, startBackground, stopBackground, _state: () => ({ auth, paidCfg }) };
}
