import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ADMIN_TABS, type AdminTabId } from '@store/core';
import { supabase } from './supabase';
import { api } from './api';

export type StaffRole = 'owner' | 'manager' | 'staff';

/**
 * Staff must pass a TOTP challenge before the shell opens. Mirrors the API's STAFF_MFA_REQUIRED
 * (both default on); set VITE_STAFF_MFA_REQUIRED=false only alongside STAFF_MFA_REQUIRED=false,
 * or the API will refuse every call from a session this app let through.
 */
export const MFA_REQUIRED = import.meta.env.VITE_STAFF_MFA_REQUIRED?.trim().toLowerCase() !== 'false';

/**
 * Assurance level of the session, read from its access token's `aal` claim — the same value
 * supabase.auth.mfa.getAuthenticatorAssuranceLevel() reports as currentLevel, but synchronous,
 * so the router never renders the shell for a session that has not passed MFA yet. This only
 * decides what to show; the API checks the (signature-verified) token on every request.
 */
function sessionAal(session: Session | null): string | null {
  const payload = session?.access_token.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const aal = (JSON.parse(json) as { aal?: unknown }).aal;
    return typeof aal === 'string' ? aal : null;
  } catch {
    return null;
  }
}

interface AuthState {
  session: Session | null;
  loading: boolean;
  configured: boolean;
  /** Current staff member's role (Backend §access) — null until resolved after sign-in. */
  role: StaffRole | null;
  /**
   * The admin tabs this member may open, resolved by the API (owners and unrestricted members get
   * every tab), in sidebar order. null until /v1/admin/me has answered.
   */
  tabs: AdminTabId[] | null;
  /** Signed in with a password but has not completed the TOTP step for this session yet. */
  mfaPending: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [tabs, setTabs] = useState<AdminTabId[] | null>(null);

  const mfaPending = useMemo(() => MFA_REQUIRED && !!session && sessionAal(session) !== 'aal2', [session]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // Until MFA is done the API answers 403 MFA_REQUIRED, so there is no role to ask for yet.
    if (!session || mfaPending) {
      setRole(null);
      setTabs(null);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      api
        .get<{ role: StaffRole; tabs?: AdminTabId[] }>('/v1/admin/me')
        .then((me) => {
          if (cancelled) return;
          setRole(me.role);
          // An API from before tab access sends no list: show every tab and let the API decide.
          setTabs(me.tabs ?? ADMIN_TABS.map((t) => t.id));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          // 401/403: not (or no longer) an active team member, so nothing to open. Anything else
          // (a cold start, a network blip) is retried with backoff, keeping the shell waiting
          // rather than telling an owner they have no access.
          if (/^40[13]:/.test(String((err as Error)?.message ?? err))) {
            setRole(null);
            setTabs([]);
            return;
          }
          timer = setTimeout(() => load(attempt + 1), Math.min(30_000, 1_000 * 2 ** attempt));
        });
    };
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session, mfaPending]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase not configured');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };
  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  return (
    <Ctx.Provider value={{ session, loading, configured: !!supabase, role, tabs, mfaPending, signIn, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
}
