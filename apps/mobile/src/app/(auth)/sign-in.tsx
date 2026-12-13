import { usePhoneOtp } from '@store/storefront-kit/react';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Linking, View } from 'react-native';
import { brand } from '../../brand';
import { CodeInput } from '../../features/auth/CodeInput';
import { DevSignIn, devSignInEnabled } from '../../features/auth/DevSignIn';
import { formatPhone } from '../../features/auth/profile';
import { api } from '../../lib/api';
import { getSupabase } from '../../lib/supabase';
import { useTheme } from '../../theme';
import { Button, Eyebrow, Header, Icon, Input, Notice, Row, Screen, Stack, Text } from '../../ui';

export default function SignIn() {
  const t = useTheme();
  const { dev } = useLocalSearchParams<{ dev?: string }>();
  const channels = useQuery({ queryKey: ['auth-channels'], queryFn: api.auth.channels, staleTime: 5 * 60_000 });
  const smsAvailable = !!channels.data?.sms;
  const otp = usePhoneOtp({
    getSupabase,
    requestSms: smsAvailable ? (phone) => api.auth.otpChannel(phone, 'sms') : undefined,
    // The session change re-renders the root navigator, which moves on to details or home.
    onSignedIn: () => undefined,
  });
  const channel = otp.viaSms || (channels.data && !channels.data.whatsapp && smsAvailable) ? 'SMS' : 'WhatsApp';
  const noChannel = channels.data && !channels.data.whatsapp && !channels.data.sms;

  const header = (
    <Header
      onBack={() => (otp.step === 'verify' ? otp.restart() : router.back())}
      right={<Image source={require('../../../assets/images/keva-mark.png')} style={{ width: 32, height: 32, borderRadius: 16 }} />}
    />
  );

  if (otp.step === 'verify') {
    return (
      <Screen
        header={header}
        footer={<Button label="Verify and continue" block loading={otp.busy} disabled={otp.code.length !== 6} onPress={() => otp.verify(otp.code)} />}
      >
        <Stack gap="sm">
          <Text variant="display">Enter the 6-digit code</Text>
          <Text variant="body" tone="muted">
            Code sent on {channel} to <Text variant="bodyStrong">{formatPhone(otp.sentTo)}</Text>
          </Text>
          <Text variant="metaStrong" tone="accent" onPress={otp.restart} accessibilityRole="link">
            Change number
          </Text>
        </Stack>
        <CodeInput value={otp.code} onChange={otp.setCode} disabled={otp.busy} />
        {!!otp.error && <Notice tone="danger">{otp.error}</Notice>}
        {!!otp.notice && <Notice tone="success">{otp.notice}</Notice>}
        <Row gap="xs" style={{ flexWrap: 'wrap' }}>
          {otp.resendIn > 0 ? (
            <Text variant="meta" tone="muted">
              Didn’t get it? Resend in 00:{String(otp.resendIn).padStart(2, '0')}
            </Text>
          ) : (
            <Text variant="metaStrong" tone="accent" accessibilityRole="button" onPress={otp.resend}>
              Resend code
            </Text>
          )}
          {otp.canSendBySms && otp.resendIn === 0 && (
            <Text variant="metaStrong" tone="accent" accessibilityRole="button" onPress={otp.sendBySms}>
              · Send by SMS instead
            </Text>
          )}
        </Row>
      </Screen>
    );
  }

  return (
    <Screen
      header={header}
      footer={
        <>
          <Button label="Send code" block loading={otp.busy} disabled={!otp.phoneValid || !!noChannel} onPress={() => otp.sendCode()} />
          <Text variant="meta" tone="muted" align="center">
            By continuing you agree to the{' '}
            <Text variant="metaStrong" tone={brand.termsUrl ? 'accent' : 'muted'} onPress={brand.termsUrl ? () => void Linking.openURL(brand.termsUrl!) : undefined}>
              Terms
            </Text>{' '}
            and{' '}
            <Text variant="metaStrong" tone={brand.privacyUrl ? 'accent' : 'muted'} onPress={brand.privacyUrl ? () => void Linking.openURL(brand.privacyUrl!) : undefined}>
              Privacy policy
            </Text>
            .
          </Text>
        </>
      }
    >
      <Stack gap="sm">
        <Eyebrow>Hello there</Eyebrow>
        <Text variant="display">Your mobile number</Text>
        <Text variant="body" tone="muted">
          {noChannel ? 'We sign you in with a 6-digit code. No password to remember.' : `We will send a 6-digit code on ${channel}. No password to remember.`}
        </Text>
      </Stack>
      {noChannel && (
        <Notice tone="warning" title="Sign-in codes are paused">
          We can’t send codes right now. Please try again shortly.
        </Notice>
      )}
      <Input
        label="Mobile number"
        size="lg"
        value={otp.phone.replace(/^(\d{5})(\d+)/, '$1 $2')}
        onChangeText={otp.setPhone}
        keyboardType="number-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        placeholder="98450 21234"
        autoFocus
        maxLength={11}
        returnKeyType="done"
        onSubmitEditing={() => otp.phoneValid && otp.sendCode()}
        prefix={
          <View style={{ paddingRight: t.space.sm, borderRightWidth: 1, borderRightColor: t.colors.border }}>
            <Text variant="bodyStrong">IN +91</Text>
          </View>
        }
      />
      <Row gap="xs">
        <Icon name="shield" size={14} tone="accentText" />
        <Text variant="meta" tone="muted">
          Your details stay private and secure
        </Text>
      </Row>
      {!!otp.error && <Notice tone="danger">{otp.error}</Notice>}
      {devSignInEnabled && <DevSignIn autoSubmit={dev === 'auto'} />}
    </Screen>
  );
}
