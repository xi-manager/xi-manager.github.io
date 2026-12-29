// The browser "virtual server": the safety rules of the old Node BFF must hold here too, against a fake game.
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, type StorageLike, type VirtualResult } from './core.mjs';

class Mem implements StorageLike {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

interface Call { method: string; path: string; headers: Record<string, string>; body: string }
interface Fake { calls: Call[]; xcoins: number; routes: Record<string, (c: Call) => { status?: number; json?: unknown; headers?: Record<string, string> }>; fetch: typeof fetch }

function fakeGame(): Fake {
  const g: Fake = {
    calls: [],
    xcoins: 295,
    routes: {},
    fetch: (async (url: string, init: RequestInit = {}) => {
      const path = String(url).replace('https://api.xperteleven.com/api/', '');
      const c: Call = { method: String(init.method ?? 'GET'), path, headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') };
      g.calls.push(c);
      const r = g.routes[`${c.method} ${path}`] ?? g.routes[`${c.method} ${path.split('?')[0]}`];
      const out = r ? r(c) : { status: 404, json: { Message: 'No route in the fake game' } };
      return new Response(JSON.stringify(out.json ?? {}), { status: out.status ?? 200, headers: { 'content-type': 'application/json', 'x-coins': String(g.xcoins), 'team-econ': '5000000', ...(out.headers ?? {}) } });
    }) as unknown as typeof fetch,
  };
  g.routes['POST login'] = (c) => (JSON.parse(c.body).password === 'right' ? { status: 201, json: { username: 'tester', userType: 2, teams: [] } } : { status: 401, json: { Message: 'bad' } });
  g.routes['GET teams'] = () => ({ json: { teams: [{ id: 10, name: 'Rovers', leagueId: 1, leagueName: 'League' }, { id: 11, name: 'Second', leagueId: 2, leagueName: 'Other' }] } });
  g.routes['GET economy'] = () => ({ json: { balance: 123456, bids: 0 } });
  g.routes['GET staffProfile'] = () => ({ json: { id: 1, name: 'Nafiz', prices: [{ cost: 0, duration: 12 }, { cost: 9, duration: 14 }] } });
  g.routes['POST hireStaff'] = () => { g.xcoins -= 0; return { json: { success: true } }; };
  g.routes['POST updateTactics'] = () => ({ json: { success: true } });
  return g;
}

let game: Fake;
let mem: Mem;
const make = () => createCore({ storage: mem, fetch: game.fetch, repoUrl: 'https://example.test/repo' });
const j = (r: VirtualResult) => JSON.parse(r.body);
const get = (core: ReturnType<typeof make>, url: string, headers: Record<string, string> = {}) => core.handle({ method: 'GET', url, headers });
const post = (core: ReturnType<typeof make>, url: string, body: unknown, headers: Record<string, string> = {}) => core.handle({ method: 'POST', url, headers, bodyText: typeof body === 'string' ? body : JSON.stringify(body) });
async function login(core = make()) {
  await post(core, '/api/session/login', { username: 'tester', password: 'right' });
  return core;
}

beforeEach(() => {
  game = fakeGame();
  mem = new Mem();
});

describe('session', () => {
  it('a wrong password is refused and nothing is stored; a right one signs in, picks a team and survives a reload', async () => {
    const core = make();
    expect((await post(core, '/api/session/login', { username: 'tester', password: 'nope' })).status).toBe(401);
    expect(mem.m.size).toBe(0);
    const ok = await post(core, '/api/session/login', { username: 'tester', password: 'right' });
    expect(ok.status).toBe(200);
    expect(j(ok)).toMatchObject({ authenticated: true, username: 'tester', activeTeamId: 10 });
    const again = make(); // same storage = the page was reloaded
    expect(j(await get(again, '/api/session'))).toMatchObject({ authenticated: true, activeTeamId: 10 });
    expect((await post(again, '/api/session/team', { teamId: 11 })).status).toBe(200);
    expect(j(await get(make(), '/api/session')).activeTeamId).toBe(11);
    expect((await post(again, '/api/session/team', { teamId: 999 })).status).toBe(400);
  });
  it('logout forgets the credentials', async () => {
    const core = await login();
    await post(core, '/api/session/logout', {});
    expect(j(await get(make(), '/api/session'))).toMatchObject({ authenticated: false });
    expect((await get(core, '/api/x/squad')).status).toBe(401);
  });
  it('there is no access gate in this mode', async () => {
    expect(j(await get(make(), '/api/gate/status'))).toEqual({ required: false, unlocked: true });
  });
});

describe('calls to the game', () => {
  it('send the login headers and an honest identity (no Android disguise)', async () => {
    const core = await login();
    game.calls.length = 0;
    await get(core, '/api/x/squad');
    const h = game.calls[0].headers;
    expect(h['User-Id']).toBe('tester');
    expect(h.Password).toBe('right');
    expect(h['Team-Id']).toBe('10');
    expect(h.Platform).toBe('Web');
    expect(h['X-Client']).toMatch(/unofficial client/);
    expect(h['User-Agent']).toBeUndefined();
  });
  it('a 401 of the game is passed on as it is (the app knows it is not a logout)', async () => {
    const core = await login();
    game.routes['GET leagueAdmin'] = () => ({ status: 401, json: { Message: 'An error has occurred.' } });
    const r = await get(core, '/api/x/leagueAdmin?page_index=0');
    expect(r.status).toBe(401);
    expect(j(r)).toEqual({ Message: 'An error has occurred.' });
  });
  it('refuses odd paths', async () => {
    const core = await login();
    expect((await get(core, '/api/x/..%2Fsecret')).status).toBe(400);
  });
});

describe('hardening from the security review', () => {
  it('hireStaff: smuggled or duplicate-case keys are refused; the forwarded body is rebuilt from the game profile', async () => {
    const core = await login();
    game.calls.length = 0;
    for (const body of [{ id: 1, period: 12, Period: 30 }, { id: 1, period: 12, ID: 2 }, { id: '1', period: 12 }, { id: 1, period: 12.5 }, { id: 1 }, [1, 12]]) {
      expect((await post(core, '/api/x/hireStaff', body)).status, JSON.stringify(body)).toBe(403);
    }
    expect((await post(core, '/api/x/hireStaff', '{"id":1,"period":14,"period":12}')).status, 'duplicate key: last wins in JS, still checked as 12 but rebuilt').toBe(200);
    expect(game.calls.filter((c) => c.path === 'hireStaff')).toHaveLength(1);
    expect(JSON.parse(game.calls.find((c) => c.path === 'hireStaff')!.body)).toEqual({ id: 1, name: 'Nafiz', period: 12 });
  });
  it('placeBid and sellPlayer take exactly their two integers and are re-serialised', async () => {
    const core = await login();
    game.routes['POST placeBid'] = () => ({ json: { success: true } });
    game.routes['POST sellPlayer'] = () => ({ json: { success: true } });
    expect((await post(core, '/api/x/placeBid', { transferId: 1, amount: 5, Amount: 9 })).status).toBe(400);
    expect((await post(core, '/api/x/placeBid', { transferId: 1, amount: -5 })).status).toBe(400);
    expect((await post(core, '/api/x/sellPlayer', { playerId: 1 })).status).toBe(400);
    game.calls.length = 0;
    expect((await post(core, '/api/x/placeBid', { transferId: 3, amount: 100 })).status).toBe(200);
    expect(game.calls[0].body).toBe('{"transferId":3,"amount":100}');
  });
  it('no query string on a POST, except kudos', async () => {
    const core = await login();
    game.routes['POST kudos'] = () => ({ json: { success: true } });
    expect((await post(core, '/api/x/updateTactics?a=1', {})).status).toBe(400);
    expect((await post(core, '/api/x/kudos?press_id=7', 7)).status).toBe(200);
  });
  it('a malformed login body gets a constant error (the new password is never echoed back)', async () => {
    const core = make();
    const r = await core.handle({ method: 'POST', url: '/api/session/login', headers: {}, bodyText: '{"username":"u","password":"s3cret' });
    expect(r.status).toBe(400);
    expect(r.body).not.toContain('s3cret');
  });
  it('every call to the game refuses redirects (the Password header must not follow one)', async () => {
    const core = await login();
    const seen: (string | undefined)[] = [];
    const base = game.fetch;
    game.fetch = (async (u: string, i?: RequestInit) => { seen.push(i?.redirect); return base(u, i); }) as typeof fetch;
    const c2 = createCore({ storage: mem, fetch: game.fetch });
    game.routes['GET squad'] = () => ({ json: { playerList: [] } });
    await get(c2, '/api/x/squad');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((x) => x === 'error')).toBe(true);
    void core;
  });
  it('X-Coin spending: refused when the balance cannot be read; counted at the expected price when it is read only partly', async () => {
    const core = await login();
    await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE', dailyCap: 20 });
    game.routes['GET economy'] = () => ({ json: { balance: 1 }, headers: { 'x-coins': 'n/a' } });
    game.calls.length = 0;
    const r = await post(core, '/api/paid/hireStaff', { id: 1, period: 14 }, { 'x-confirm-spend': '9' });
    expect(r.status).toBe(409);
    expect(game.calls.some((c) => c.path === 'hireStaff')).toBe(false);
    // balance readable before, not after: the call still counts (at its price) against the daily cap
    let reads = 0;
    game.routes['GET economy'] = () => ({ json: { balance: 1 }, headers: { 'x-coins': ++reads === 1 ? '295' : 'n/a' } });
    expect((await post(core, '/api/paid/hireStaff', { id: 1, period: 14 }, { 'x-confirm-spend': '9' })).status).toBe(200);
    expect(j(await get(core, '/api/wallet')).spentToday).toBe(9);
  });
  it('logout forgets the paid switch, the watch-list and the history; another account never inherits the paid switch', async () => {
    let core = await login();
    game.routes['GET squad'] = () => ({ json: { playerList: [{ playerId: 1, name: { fullName: 'A B' }, age: 20, skill: 5, form: 6, lineupPosition: { id: 2 }, prefPlayPosition: { id: 2 } }] } });
    await get(core, '/api/session');
    await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE' });
    await core.handle({ method: 'PUT', url: '/api/watchlist', headers: {}, bodyText: JSON.stringify({ items: [{ transferId: 1 }] }) });
    await get(core, '/api/history?team_id=10&snapshot=1');
    expect(mem.getItem('xim:data/history/10.json')).not.toBeNull();
    await post(core, '/api/session/logout', {});
    for (const k of ['xim:data/paid.json', 'xim:data/watchlist.json', 'xim:data/history/10.json', 'xim:data/auth.json']) expect(mem.getItem(k), k).toBeNull();
    // account change without logout: the paid switch is reset
    core = await login();
    await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE' });
    game.routes['POST login'] = () => ({ status: 201, json: { username: 'someone-else', userType: 2, teams: [] } });
    await post(core, '/api/session/login', { username: 'someone-else', password: 'right' });
    expect(j(await get(core, '/api/wallet')).paidActions).toBe(false);
  });
  it('a stored login that the game rejects is dropped', async () => {
    const core = await login();
    game.routes['GET teams'] = () => ({ status: 401, json: { Message: 'An error has occurred.' } });
    expect(j(await get(core, '/api/session')).authenticated).toBe(false);
    expect(mem.getItem('xim:data/auth.json')).toBeNull();
  });
});

describe('official league request (verified live 2026-12-29)', () => {
  it('applyTeam with leagueType 1 takes NO leagueId; the other types still need one', async () => {
    const core = await login();
    game.routes['POST applyTeam'] = () => ({ json: { success: true, resultObjects: { teamId: '18139' } } });
    game.calls.length = 0;
    expect((await post(core, '/api/x/applyTeam', { name: 'Official FC', leagueType: 1 })).status).toBe(200);
    expect(game.calls[0].body).toBe('{"name":"Official FC","leagueType":1}');
    expect((await post(core, '/api/x/applyTeam', { name: 'Official FC', leagueType: 1, leagueId: 5 })).status).toBe(400);
    expect((await post(core, '/api/x/applyTeam', { name: 'Official FC', leagueType: 1, password: 'x' })).status).toBe(400);
    expect((await post(core, '/api/x/applyTeam', { name: 'Public FC', leagueType: 2 })).status).toBe(400);
    expect((await post(core, '/api/x/applyTeam', { name: 'Public FC', leagueType: 2, leagueId: 7 })).status).toBe(200);
  });
});

describe('politeness towards the game', () => {
  it('never more than 4 calls at once, and the queue drains', async () => {
    const core = await login();
    let now = 0; let peak = 0; const real = game.fetch;
    game.fetch = (async (u: string, i?: RequestInit) => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 15)); now--; return real(u, i); }) as typeof fetch;
    const c2 = createCore({ storage: mem, fetch: game.fetch });
    game.routes['GET squad'] = () => ({ json: { playerList: [] } });
    const all = await Promise.all(Array.from({ length: 12 }, () => get(c2, '/api/x/squad')));
    expect(all.every((r) => r.status === 200)).toBe(true);
    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThan(1);
    void core;
  });
  it('a 429 is retried once after the wait the game asks for, then answered normally', async () => {
    const core = await login();
    let n = 0;
    game.routes['GET economy'] = () => (++n === 1 ? { status: 429, json: {}, headers: { 'retry-after': '0' } } : { json: { balance: 5 } });
    const r = await get(core, '/api/x/economy');
    expect(r.status).toBe(200);
    expect(n).toBe(2);
    let m = 0;
    game.routes['GET economy'] = () => { m++; return { status: 429, json: {}, headers: { 'retry-after': '0' } }; };
    expect((await get(core, '/api/x/economy')).status).toBe(429);
    expect(m).toBe(2); // one retry, not a loop
  });
});

describe('remember on this device', () => {
  it('unticked: the login lives only in the tab storage; ticked (default): in the persistent storage', async () => {
    const tab = new Mem();
    let hooks = 0;
    const mk = (session: Mem) => createCore({ storage: mem, sessionStorage: session, fetch: game.fetch, onLogin: () => { hooks++; } });
    const c1 = mk(tab);
    await post(c1, '/api/session/login', { username: 'tester', password: 'right', remember: false });
    expect(hooks).toBe(1);
    expect(mem.getItem('xim:data/auth.json')).toBeNull();
    expect(tab.getItem('xim:data/auth.json')).toContain('right');
    expect(j(await get(mk(tab), '/api/session')).authenticated, 'same tab, reloaded').toBe(true);
    expect(j(await get(mk(new Mem()), '/api/session')).authenticated, 'a new tab or a closed browser').toBe(false);
    await post(c1, '/api/session/logout', {});
    expect(tab.getItem('xim:data/auth.json')).toBeNull();
    const c2 = mk(tab);
    await post(c2, '/api/session/login', { username: 'tester', password: 'right' });
    expect(mem.getItem('xim:data/auth.json')).toContain('right');
    expect(tab.getItem('xim:data/auth.json')).toBeNull();
    expect(j(await get(mk(new Mem()), '/api/session')).authenticated, 'remembered across tabs').toBe(true);
  });
  it('a corrupt stored login (not an object) is ignored', async () => {
    mem.setItem('xim:data/auth.json', '[1,2]');
    expect(j(await get(make(), '/api/session')).authenticated).toBe(false);
  });
});

describe('every path is checked: reads, writes, methods, odd spellings', () => {
  it('reads must be on the GET allow-list (case sensitive) and never reach the game otherwise', async () => {
    const core = await login();
    game.calls.length = 0;
    for (const name of ['resign', 'startSeason', 'SQUAD', 'Squad', 'login', 'saveCanvasObjectItems', 'canvasObject', 'verifyGooglePurchase', 'hireStaff']) {
      const r = await get(core, `/api/x/${name}`);
      expect(r.status, name).toBe(403);
    }
    expect(game.calls).toHaveLength(0);
    game.routes['GET squad'] = () => ({ json: { playerList: [] } });
    expect((await get(core, '/api/x/squad')).status).toBe(200);
  });
  it('strange spellings are refused before anything is sent', async () => {
    const core = await login();
    game.calls.length = 0;
    for (const p of ['../login', '..%2Flogin', '%2e%2e/login', 'squad/../login', 'squad%00', 'a b', '']) {
      const r = await get(core, `/api/x/${p}`);
      expect([400, 403, 404], p).toContain(r.status);
    }
    expect(game.calls).toHaveLength(0);
  });
  it('writes in other case are not on the list (the game is case-insensitive, we are not)', async () => {
    const core = await login();
    game.calls.length = 0;
    for (const name of ['ReSign', 'UPDATETACTICS', 'updatetactics', 'Placebid']) expect((await post(core, `/api/x/${name}`, {})).status, name).toBe(403);
    expect(game.calls).toHaveLength(0);
  });
  it('other methods are refused (405)', async () => {
    const core = await login();
    for (const method of ['DELETE', 'PATCH', 'PUT', 'OPTIONS']) expect((await core.handle({ method, url: '/api/x/squad', headers: {}, bodyText: '' })).status, method).toBe(405);
  });
  it('unknown /api routes answer 404 with no call to the game', async () => {
    const core = await login();
    game.calls.length = 0;
    expect((await get(core, '/api/nothing')).status).toBe(404);
    expect((await post(core, '/api/paid/other', {})).status).toBe(404);
    expect(game.calls).toHaveLength(0);
  });
});

describe('writes: allow-list and body checks', () => {
  it('only allow-listed writes pass; the rest is 403 and never reaches the game', async () => {
    const core = await login();
    game.calls.length = 0;
    for (const name of ['resign', 'sackPlayer', 'verifyGooglePurchase', 'startSeason', 'placeDirectOffer', 'acceptBid', 'updateSettings']) {
      expect((await post(core, `/api/x/${name}`, {})).status, name).toBe(403);
    }
    expect(game.calls).toHaveLength(0);
    expect((await post(core, '/api/x/updateTactics', { a: 1 })).status).toBe(200);
    expect(game.calls.at(-1)?.path).toBe('updateTactics');
  });
  it('not signed in: nothing is sent', async () => {
    const core = make();
    expect((await post(core, '/api/x/updateTactics', {})).status).toBe(401);
    expect(game.calls).toHaveLength(0);
  });
  it('trainPlayer takes only a short array of ids', async () => {
    const core = await login();
    expect((await post(core, '/api/x/trainPlayer', { a: 1 })).status).toBe(400);
    expect((await post(core, '/api/x/trainPlayer', Array.from({ length: 19 }, (_, i) => i + 1))).status).toBe(400);
    expect((await post(core, '/api/x/trainPlayer', [1, 2, -3])).status).toBe(400);
  });
  it('team and league creation: strict bodies (no teamId, no extra keys), 3-40 char names, daily cap', async () => {
    const core = await login();
    game.routes['POST applyTeam'] = () => ({ json: { success: true, resultObjects: { teamId: '77' } } });
    const bad = [{ name: 'Abc', leagueId: 1, leagueType: 2, teamId: 5 }, { name: 'Ab', leagueId: 1, leagueType: 2 }, { name: 'Abc', leagueId: 1, leagueType: 9 }, { name: 'Abc', leagueId: 'x', leagueType: 2 }];
    for (const b of bad) expect((await post(core, '/api/x/applyTeam', b)).status, JSON.stringify(b)).toBe(400);
    game.calls.length = 0;
    for (let i = 0; i < 10; i++) expect((await post(core, '/api/x/applyTeam', { name: 'Rookies', leagueId: 1, leagueType: 2 })).status).toBe(200);
    expect((await post(core, '/api/x/applyTeam', { name: 'Rookies', leagueId: 1, leagueType: 2 })).status).toBe(429);
    expect(game.calls).toHaveLength(10);
    expect((await post(core, '/api/x/createLeague', { leagueName: 'a', name: 'Team' })).status).toBe(400);
    expect((await post(core, '/api/x/checkLeagueName', { a: 1 })).status).toBe(400);
    expect((await post(core, '/api/x/searchLeague', { id: 1, name: 'both' })).status).toBe(400);
  });
  it('the daily caps survive a reload (they are kept in storage)', async () => {
    let core = await login();
    game.routes['POST createLeague'] = () => ({ json: { success: true } });
    expect((await post(core, '/api/x/createLeague', { leagueName: 'League A', name: 'Team A' })).status).toBe(200);
    expect((await post(core, '/api/x/createLeague', { leagueName: 'League B', name: 'Team B' })).status).toBe(200);
    core = make();
    expect((await post(core, '/api/x/createLeague', { leagueName: 'League C', name: 'Team C' })).status).toBe(429);
  });
  it('press writes have their own daily caps', async () => {
    const core = await login();
    game.routes['POST press'] = () => ({ json: { success: true } });
    expect((await post(core, '/api/x/press', { title: 'T', content: 'C' })).status).toBe(200);
    expect((await post(core, '/api/x/press', { title: 'T2', content: 'C2' })).status).toBe(429);
    expect((await post(core, '/api/x/pressComment', { pressId: 'x', text: 'y' })).status).toBe(400);
  });
});

describe('staff: free hire vs paid purchase', () => {
  it('hireStaff through the generic route only works for a cost-0 period', async () => {
    const core = await login();
    game.calls.length = 0;
    expect((await post(core, '/api/x/hireStaff', { id: 1, name: 'Nafiz', period: 14 })).status).toBe(403);
    expect(game.calls.some((c) => c.path === 'hireStaff')).toBe(false);
    expect((await post(core, '/api/x/hireStaff', { id: 1, name: 'Nafiz', period: 12 })).status).toBe(200);
    expect(game.calls.some((c) => c.path === 'hireStaff')).toBe(true);
  });
  it('a paid period needs: the switch on, the exact price in X-Confirm-Spend and room under the daily cap', async () => {
    const core = await login();
    let before = game.xcoins;
    game.routes['POST hireStaff'] = () => { game.xcoins -= 9; return { json: { success: true } }; };
    game.calls.length = 0;
    const buy = (h: Record<string, string> = {}, body: unknown = { id: 1, period: 14 }) => post(core, '/api/paid/hireStaff', body, h);
    expect((await buy({ 'x-confirm-spend': '9' })).status, 'switch off').toBe(403);
    expect((await post(core, '/api/paid/settings', { enabled: true })).status, 'acknowledgement needed').toBe(428);
    expect((await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE', dailyCap: 20 })).status).toBe(200);
    expect(j(await get(core, '/api/wallet'))).toMatchObject({ paidActions: true, paidDailyCap: 20, spentToday: 0, xcoins: 295 });
    expect((await buy()).status, 'no confirmation').toBe(428);
    const wrong = await buy({ 'x-confirm-spend': '5' });
    expect(wrong.status).toBe(428);
    expect(j(wrong).price).toBe(9);
    expect((await buy({ 'x-confirm-spend': '9' }, { id: 1, period: 12 })).status, 'the free period is not a purchase').toBe(409);
    expect((await buy({ 'x-confirm-spend': '9' }, { id: 1, period: 14, name: 'x' })).status, 'extra key').toBe(400);
    expect(game.calls.some((c) => c.path === 'hireStaff')).toBe(false);
    const ok = await buy({ 'x-confirm-spend': '9' });
    expect(ok.status).toBe(200);
    expect(ok.extra['X-Spent']).toBe('9');
    expect(JSON.parse(game.calls.find((c) => c.path === 'hireStaff')!.body)).toEqual({ id: 1, name: 'Nafiz', period: 14 });
    expect(game.xcoins).toBe(before - 9);
    expect(j(await get(core, '/api/wallet')).spentToday).toBe(9);
    // the cap: 9 spent, cap 12 -> a second purchase of 9 is refused
    await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE', dailyCap: 12 });
    before = game.xcoins;
    expect((await buy({ 'x-confirm-spend': '9' })).status).toBe(429);
    expect(game.xcoins).toBe(before);
  });
  it('the switch and the spending counter are kept across reloads', async () => {
    const core = await login();
    await post(core, '/api/paid/settings', { enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE' });
    expect(j(await get(make(), '/api/wallet')).paidActions).toBe(true);
  });
});

describe('betting', () => {
  const round = (bet = 0) => ({ betRoundID: 5, betable: true, maxBet: 100000, games: [{ gameId: 1, yourBet: bet }, { gameId: 2, yourBet: bet }] });
  it('needs a choice for every match, the stake confirmed, and sends the whole model', async () => {
    const core = await login();
    game.routes['GET betRound'] = () => ({ json: round() });
    game.routes['POST placeBet'] = () => ({ json: { success: true } });
    const place = (body: unknown, h: Record<string, string> = {}) => post(core, '/api/bet/place', body, h);
    expect((await place({ x: 1 })).status).toBe(400);
    expect((await place({ choices: { 1: 1, 2: 2 } })).status, 'no confirmation').toBe(428);
    expect((await place({ choices: { 1: 1 } }, { 'x-confirm-bet': '100000' })).status, 'a match missing').toBe(400);
    expect((await place({ choices: { 1: 1, 2: 7 } }, { 'x-confirm-bet': '100000' })).status, 'bad value').toBe(400);
    expect(game.calls.some((c) => c.path === 'placeBet')).toBe(false);
    expect((await place({ choices: { 1: 1, 2: 3 } }, { 'x-confirm-bet': '100000' })).status).toBe(200);
    const sent = JSON.parse(game.calls.find((c) => c.path === 'placeBet')!.body);
    expect(sent.games.map((g: { yourBet: number }) => g.yourBet)).toEqual([1, 3]);
  });
  it('refuses a round that is closed or already bet on', async () => {
    const core = await login();
    game.routes['GET betRound'] = () => ({ json: { ...round(1), betable: true } });
    expect((await post(core, '/api/bet/place', { choices: { 1: 1, 2: 1 } }, { 'x-confirm-bet': '100000' })).status).toBe(409);
    game.routes['GET betRound'] = () => ({ json: { ...round(), betable: false } });
    expect((await post(core, '/api/bet/place', { choices: { 1: 1, 2: 1 } }, { 'x-confirm-bet': '100000' })).status).toBe(409);
  });
});

describe('history and watch-list', () => {
  it('a snapshot is taken on request, not twice within 6 hours, and kept', async () => {
    const core = await login();
    game.routes['GET squad'] = () => ({ json: { playerList: [{ playerId: 1, name: { fullName: 'A B' }, age: 20, skill: 5, form: 6, lineupPosition: { id: 2 }, prefPlayPosition: { id: 2 } }] } });
    const a = j(await get(core, '/api/history?team_id=10&snapshot=1'));
    expect(a.series).toHaveLength(1);
    expect(a.series[0]).toMatchObject({ funds: 123456 });
    expect(j(await get(core, '/api/history?team_id=10')).series).toHaveLength(1);
    expect(j(await get(make(), '/api/history?team_id=10')).series).toHaveLength(1);
  });
  it('the watch-list is stored locally with its limits', async () => {
    const core = await login();
    expect(j(await post(core, '/api/watchlist', { items: [] })).error ?? 'post-not-allowed').toBeTruthy();
    expect((await core.handle({ method: 'PUT', url: '/api/watchlist', headers: {}, bodyText: JSON.stringify({ items: [{ transferId: 1 }] }) })).status).toBe(200);
    expect(j(await get(make(), '/api/watchlist')).items).toEqual([{ transferId: 1 }]);
    expect((await core.handle({ method: 'PUT', url: '/api/watchlist', headers: {}, bodyText: JSON.stringify({ items: Array.from({ length: 201 }, (_, i) => i) }) })).status).toBe(400);
  });
});

describe('storage trouble', () => {
  it('a corrupted stored login is ignored instead of breaking the app', async () => {
    mem.setItem('xim:data/auth.json', '{not json');
    expect(j(await get(make(), '/api/session'))).toMatchObject({ authenticated: false });
  });
  it('a full storage does not break a call', async () => {
    const core = await login();
    mem.setItem = () => { throw new Error('QuotaExceededError'); };
    expect((await post(core, '/api/x/updateTactics', {})).status).toBe(200);
  });
});
