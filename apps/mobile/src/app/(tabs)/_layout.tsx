import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect, useState, type ComponentProps } from 'react';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { onTabRootInset, TabBar, usesSystemTabBar, type IconName } from '../../ui';

type SFIcon = NonNullable<Extract<ComponentProps<typeof NativeTabs.Trigger.Icon>, { sf?: unknown }>['sf']>;

/** The tab roots: the kit icon for the drawn bar, and the SF Symbol pair (outline, filled when selected) for the iOS system bar. */
const TABS: { name: string; title: string; icon: IconName; sf: SFIcon }[] = [
  { name: 'index', title: 'Home', icon: 'home', sf: { default: 'house', selected: 'house.fill' } },
  { name: 'store', title: 'Store', icon: 'bag', sf: { default: 'bag', selected: 'bag.fill' } },
  { name: 'care', title: 'Care', icon: 'care', sf: { default: 'heart.text.square', selected: 'heart.text.square.fill' } },
  { name: 'account', title: 'Account', icon: 'user', sf: { default: 'person.crop.circle', selected: 'person.crop.circle.fill' } },
];

/** Zero-width space: makes the first title differ from the final one without changing what is drawn. */
const NUDGE = String.fromCharCode(0x200b);

/**
 * Cold-start workaround for the iOS system bar (react-native-screens 4.31, seen on iOS 26.1): UIKit lays the items out
 * before the bar has its final frame and icons, so labels sit low and the selected one truncates until a tab is chosen.
 * Changing each title once after the bar is placed makes UIKit lay the items out again. The bar is placed when a tab
 * root's bottom inset grows past the window's own; a timer or `onLayout` fires too early on a cold launch.
 * Remove once react-native-screens lays the items out with their icons in place.
 */
function useRelayoutOnceBarPlaced() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done || !usesSystemTabBar) return;
    const windowBottom = initialWindowMetrics?.insets.bottom ?? 0;
    return onTabRootInset((bottom) => {
      if (bottom > windowBottom) requestAnimationFrame(() => setDone(true));
    });
  }, [done]);
  return done;
}

export default function TabsLayout() {
  const t = useTheme();
  const relaidOut = useRelayoutOnceBarPlaced();

  if (usesSystemTabBar) {
    // The system tab bar: Liquid Glass on iOS 26+, the translucent blur bar before. Only the tint comes from the theme;
    // unselected items keep the system colour so they stay legible over whatever scrolls beneath the glass.
    return (
      <NativeTabs tintColor={t.colors.accentText}>
        {TABS.map((tab) => (
          // Screen pads its own bottom from the safe-area inset, so UIKit must not inset the scroll view a second time.
          <NativeTabs.Trigger key={tab.name} name={tab.name} disableAutomaticContentInsets contentStyle={{ backgroundColor: t.colors.background }}>
            <NativeTabs.Trigger.Icon sf={tab.sf} />
            <NativeTabs.Trigger.Label>{relaidOut ? tab.title : tab.title + NUDGE}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  }

  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.colors.background } }}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabIcon: tab.icon } as Record<string, unknown>} />
      ))}
    </Tabs>
  );
}
