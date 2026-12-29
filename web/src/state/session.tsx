import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onUnauthorized, type SessionInfo, type SessionTeam } from '../api';

interface SessionCtx {
  ready: boolean;
  session: SessionInfo;
  activeTeam: SessionTeam | undefined;
  networkError: boolean;
  refresh: () => Promise<void>;
  login: (u: string, p: string, remember?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  switchTeam: (id: number) => Promise<void>;
}

const LOGGED_OUT: SessionInfo = { authenticated: false, teams: [] };
const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo>(LOGGED_OUT);
  const [ready, setReady] = useState(false);
  const [networkError, setNetworkError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSession(await api.session());
      setNetworkError(false);
    } catch {
      setNetworkError(true);
      setSession(LOGGED_OUT);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return onUnauthorized(() => setSession(LOGGED_OUT));
  }, [refresh]);

  const login = useCallback(async (u: string, p: string, remember?: boolean) => {
    setSession(await api.login(u, p, remember));
  }, []);
  const logout = useCallback(async () => {
    setSession(await api.logout());
  }, []);
  const switchTeam = useCallback(async (id: number) => {
    setSession(await api.setTeam(id));
  }, []);

  const value = useMemo<SessionCtx>(
    () => ({ ready, session, networkError, activeTeam: session.teams.find((t) => t.id === session.activeTeamId), refresh, login, logout, switchTeam }),
    [ready, session, networkError, refresh, login, logout, switchTeam],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('SessionProvider missing');
  return v;
}
