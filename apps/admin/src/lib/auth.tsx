import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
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
      return;
    }
    api
      .get<{ role: StaffRole }>('/v1/admin/me')
      .then((me) => setRole(me.role))
      .catch(() => setRole(null));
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
    <Ctx.Provider value={{ session, loading, configured: !!supabase, role, mfaPending, signIn, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
}
