import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, shadowStyle, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

const useStyles = makeStyles((t) => ({
  wrap: { position: 'absolute', left: t.space.lg, right: t.space.lg },
  bar: {
    flexDirection: 'row',
    height: t.size.tabBar,
    borderRadius: t.radius.full,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    padding: t.space.xxs,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: t.radius.full },
  active: { backgroundColor: t.colors.primarySoft },
}));

/**
 * True where the tab roots use the platform's own tab bar instead of the drawn one below. On iOS that is the system bar
 * (Liquid Glass from iOS 26), whose height UIKit already adds to each tab's bottom safe-area inset, so `Screen` leaves no
 * extra room for it. Android has no system glass bar and keeps the drawn one.
 */
export const usesSystemTabBar = Platform.OS === 'ios';

type InsetListener = (bottom: number) => void;
const insetListeners = new Set<InsetListener>();

/**
 * Tab roots (`Screen` with `tabBarSpace`) report their bottom safe-area inset here. Under the system bar it grows past the
 * window's own inset once UIKit has placed the bar, which is the only reliable sign from JS that the bar is laid out.
 */
export function reportTabRootInset(bottom: number) {
  insetListeners.forEach((listener) => listener(bottom));
}

/** Listens to tab-root inset reports; returns the unsubscribe function. */
export function onTabRootInset(listener: InsetListener): () => void {
  insetListeners.add(listener);
  return () => insetListeners.delete(listener);
}

/**
 * Floating pill tab bar from the design (used where `usesSystemTabBar` is false). Each screen passes a custom
 * `tabIcon: IconName` option: see `(tabs)/_layout.tsx`.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const t = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.wrap, { bottom: Math.max(insets.bottom - 8, t.space.md) }]} pointerEvents="box-none">
      <View style={[s.bar, shadowStyle(t, 'lift')]}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]!;
          if ((options as { href?: unknown }).href === null) return null;
          const focused = state.index === index;
          const label = typeof options.title === 'string' ? options.title : route.name;
          const icon = ((options as { tabIcon?: IconName }).tabIcon ?? 'home') as IconName;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              style={[s.tab, focused && s.active]}
            >
              <Icon name={icon} size={20} tone={focused ? 'text' : 'textMuted'} strokeWidth={focused ? 2.2 : 1.8} />
              <Text variant="tabLabel" tone={focused ? 'default' : 'muted'}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
