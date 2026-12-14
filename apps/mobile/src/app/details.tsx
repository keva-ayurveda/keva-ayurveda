import { useAuth } from '@store/storefront-kit/react';
import { useState } from 'react';
import { Image } from 'expo-image';
import { profileOf } from '../features/auth/profile';
import { supabase } from '../lib/supabase';
import { Button, Eyebrow, Header, Input, Notice, Screen, Stack, Text } from '../ui';

/** Design 04 "Tell us about you": name and email, saved to the Supabase user's metadata. */
export default function Details() {
  const { session, signOut } = useAuth();
  const current = profileOf(session?.user);
  const [name, setName] = useState(current.fullName);
  const [email, setEmail] = useState(current.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validName = name.trim().length > 1;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function save() {
    setBusy(true);
    setError('');
    const { error: e } = await supabase().auth.updateUser({ data: { full_name: name.trim(), contact_email: email.trim().toLowerCase() } });
    setBusy(false);
    // Success updates the session, and the root navigator moves on to home.
    if (e) setError('We couldn’t save your details. Please try again.');
  }

  return (
    <Screen
      header={
        <Header
          onBack={() => void signOut()}
          right={<Image source={require('../../assets/images/keva-mark.png')} style={{ width: 32, height: 32, borderRadius: 16 }} />}
        />
      }
      footer={
        <>
          <Button label="Continue" block loading={busy} disabled={!validName || !validEmail} onPress={save} />
          <Text variant="meta" tone="muted" align="center">
            You can edit these anytime from Account
          </Text>
        </>
      }
    >
      <Stack gap="sm">
        <Eyebrow>Almost there</Eyebrow>
        <Text variant="display">Tell us about you</Text>
        <Text variant="body" tone="muted">
          Your name goes on prescriptions and orders; your email receives receipts and confirmations.
        </Text>
      </Stack>
      <Input label="Full name" icon="user" value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="Your full name" autoFocus />
      <Input
        label="Email"
        icon="mail"
        value={email}
        onChangeText={setEmail}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="you@example.com"
        error={email && !validEmail ? 'Enter a valid email address' : null}
      />
      {!!error && <Notice tone="danger">{error}</Notice>}
    </Screen>
  );
}
