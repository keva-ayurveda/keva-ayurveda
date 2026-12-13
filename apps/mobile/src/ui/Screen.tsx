import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, useTheme } from '../theme';
import { IconButton } from './IconButton';
import { reportTabRootInset, usesSystemTabBar } from './TabBar';
import { Text } from './Text';

export interface ScreenProps {
  children: ReactNode;
  /** Scrolls the body (default true). */
  scroll?: boolean;
  /** Horizontal padding on the body (default true). */
  padded?: boolean;
  /** Dark ground (welcome, Prakruthi intro, order placed). */
  tone?: 'default' | 'inverse';
  /** Soft gradient at the top (default true on the light ground). */
  glow?: boolean;
  /** Fixed header above the scroll area. */
  header?: ReactNode;
  /** Sticky bottom area (main action), kept above the home indicator and keyboard. */
  footer?: ReactNode;
  /** Leave room for the floating tab bar. */
  tabBarSpace?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: ViewStyle;
  /** Skip the top safe-area inset (when a header already handles it). */
  edgeTop?: boolean;
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  inverse: { backgroundColor: t.colors.inverse },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 320 },
  body: { flexGrow: 1, gap: t.space.lg },
  padded: { paddingHorizontal: t.space.xl },
  footer: { paddingHorizontal: t.space.xl, paddingTop: t.space.md, gap: t.space.sm },
}));

export function Screen({
  children,
  scroll = true,
  padded = true,
  tone = 'default',
  glow,
  header,
  footer,
  tabBarSpace,
  onRefresh,
  refreshing = false,
  contentStyle,
  edgeTop = true,
}: ScreenProps) {
  const t = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const showGlow = glow ?? tone === 'default';
  // The drawn tab bar floats over the content, so tab roots leave room for it. The iOS system bar is already in insets.bottom.
  const tabSpace = tabBarSpace && !usesSystemTabBar ? t.size.tabBar : 0;
  const bottomPad = footer ? t.space.lg : insets.bottom + tabSpace + t.space['2xl'];
  useEffect(() => {
    if (tabBarSpace && usesSystemTabBar) reportTabRootInset(insets.bottom);
  }, [tabBarSpace, insets.bottom]);
  const body = [s.body, padded && s.padded, { paddingBottom: bottomPad, paddingTop: header ? t.space.sm : 0 }, contentStyle];

  return (
    <View style={[s.root, tone === 'inverse' && s.inverse]}>
      <StatusBar style={tone === 'inverse' || t.scheme === 'dark' ? 'light' : 'dark'} />
      {showGlow && (
        <LinearGradient
          pointerEvents="none"
          colors={[`${t.colors.backgroundGlow}66`, `${t.colors.backgroundGlow}00`]}
          style={s.glow}
        />
      )}
      <View style={{ height: edgeTop ? insets.top : 0 }} />
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} /> : undefined}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[...body, { flex: 1 }]}>{children}</View>
        )}
        {footer && <View style={[s.footer, { paddingBottom: insets.bottom + t.space.sm }]}>{footer}</View>}
      </KeyboardAvoidingView>
    </View>
  );
}

const useHeaderStyles = makeStyles((t) => ({
  bar: { flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.lg, minHeight: 56 },
  side: { width: 44, alignItems: 'center' },
  title: { flex: 1 },
}));

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  /** Large left-aligned title (tab roots) instead of a centred one. */
  large?: boolean;
  inverse?: boolean;
}

export function Header({ title, subtitle, onBack, right, large, inverse }: HeaderProps) {
  const s = useHeaderStyles();
  return (
    <View style={s.bar}>
      {onBack ? <IconButton icon="back" onPress={onBack} raised={!inverse} accessibilityLabel="Back" /> : !large && <View style={s.side} />}
      <View style={s.title}>
        {title && (
          <Text variant={large ? 'display' : 'title'} align={large ? 'left' : 'center'} tone={inverse ? 'inverse' : 'default'} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        )}
        {subtitle && (
          <Text variant="meta" tone={inverse ? 'inverseMuted' : 'muted'} align={large ? 'left' : 'center'}>
            {subtitle}
          </Text>
        )}
      </View>
      <View style={[s.side, large && { width: undefined }]}>{right}</View>
    </View>
  );
}
