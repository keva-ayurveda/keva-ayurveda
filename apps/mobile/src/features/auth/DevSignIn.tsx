import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button, Card, Input, Notice, Stack, Text } from '../../ui';

/**
 * Development builds only: email + password sign-in for a test account, so the simulator can reach
 * the signed-in app while no phone-code channel is live. Rendered only when `__DEV__` is true and
 * EXPO_PUBLIC_DEV_SIGNIN=1, so it never ships in a release build.
 *
 * EXPO_PUBLIC_DEV_SIGNIN_EMAIL / _PASSWORD (in the gitignored .env.local) prefill it, and opening
 * keva://sign-in?dev=auto submits it, for driving the simulator from scripts.
 */
export const devSignInEnabled = __DEV__ && process.env.EXPO_PUBLIC_DEV_SIGNIN === '1';

const PREFILL = devSignInEnabled
  ? { email: process.env.EXPO_PUBLIC_DEV_SIGNIN_EMAIL ?? '', password: process.env.EXPO_PUBLIC_DEV_SIGNIN_PASSWORD ?? '' }
  : { email: '', password: '' };

export function DevSignIn({ autoSubmit = false }: { autoSubmit?: boolean }) {
  const [email, setEmail] = useState(PREFILL.email);
  const [password, setPassword] = useState(PREFILL.password);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitted = useRef(false);

  async function signIn() {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(err.message);
  }

  useEffect(() => {
    if (autoSubmit && !submitted.current && PREFILL.email && PREFILL.password) {
      submitted.current = true;
      void signIn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSubmit]);

  return (
    <Card tone="outline">
      <Stack gap="md">
        <Text variant="eyebrow" tone="muted">
          Developer sign-in
        </Text>
        <Input placeholder="Test account email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" testID="dev-email" />
        <Input placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry testID="dev-password" />
        {error && <Notice tone="danger">{error}</Notice>}
        <Button label="Sign in (dev)" variant="outline" size="sm" loading={busy} disabled={!email || !password} onPress={() => void signIn()} />
      </Stack>
    </Card>
  );
}
