import { Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold } from '@expo-google-fonts/outfit';
import { WorkSans_400Regular, WorkSans_500Medium, WorkSans_600SemiBold } from '@expo-google-fonts/work-sans';
import { AuthProvider, useAuth } from '@store/storefront-kit/react';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CartProvider } from '../lib/cart-context';
import { config, missingConfig } from '../lib/config';
import { QueryProvider } from '../lib/query';
import { getSupabase } from '../lib/supabase';
import { profileComplete } from '../features/auth/profile';
import { ThemeProvider, themeFromEnv, useTheme } from '../theme';
import { EmptyState, Screen } from '../ui';

void SplashScreen.preventAutoHideAsync();

const theme = themeFromEnv(config.theme);

function Navigator() {
  const t = useTheme();
  const { ready, signedIn, session } = useAuth();
  const complete = profileComplete(session?.user);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.colors.background } }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !complete}>
        <Stack.Screen name="details" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && complete}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[handle]" />
        <Stack.Screen name="cart" />
        <Stack.Screen name="prescriptions/upload" options={{ presentation: 'modal' }} />
        <Stack.Screen name="checkout/index" />
        <Stack.Screen name="checkout/address" options={{ presentation: 'modal' }} />
        <Stack.Screen name="order/[id]" options={{ gestureEnabled: true }} />
        <Stack.Screen name="account/orders" />
        <Stack.Screen name="account/addresses" />
        <Stack.Screen name="account/prescriptions" />
      </Stack.Protected>
      {/* Dev-only screens: never reachable in a release build. */}
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/kit" />
      </Stack.Protected>
      <Stack.Protected guard={__DEV__ && signedIn && complete}>
        <Stack.Screen name="dev/cart" />
      </Stack.Protected>
    </Stack>
  );
}

function MissingConfig() {
  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
      <EmptyState icon="settings" title="App not configured" body={`Set ${missingConfig.join(', ')} in apps/mobile/.env.local, then restart Metro.`} />
    </Screen>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    WorkSans_400Regular,
    WorkSans_500Medium,
    WorkSans_600SemiBold,
  });
  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider theme={theme}>
          {missingConfig.length ? (
            <MissingConfig />
          ) : (
            <QueryProvider>
              <AuthProvider getSupabase={getSupabase}>
                <CartProvider>
                  <Navigator />
                </CartProvider>
              </AuthProvider>
            </QueryProvider>
          )}
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
