import { Children, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type ViewStyle } from 'react-native';
import { makeStyles, useTheme } from '../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { IconWell } from './ListRow';
import { Text } from './Text';

const useStyles = makeStyles((t) => ({
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.space.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  divider: { height: 1, backgroundColor: t.colors.border },
  empty: { alignItems: 'center', gap: t.space.md, paddingVertical: t.space['4xl'], paddingHorizontal: t.space['2xl'] },
  notice: { flexDirection: 'row', gap: t.space.md, padding: t.space.lg, borderRadius: t.radius.lg, alignItems: 'flex-start' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: t.space['4xl'] },
  stack: { gap: t.space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.space.md },
}));

export function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  const s = useStyles();
  return (
    <View style={s.section}>
      <Text variant="section" accessibilityRole="header">
        {title}
      </Text>
      {actionLabel && onAction && (
        <Pressable accessibilityRole="button" onPress={onAction} style={s.action} hitSlop={8}>
          <Text variant="metaStrong" tone="accent">
            {actionLabel}
          </Text>
          <Icon name="chevronRight" size={14} tone="accentText" />
        </Pressable>
      )}
    </View>
  );
}

export function Divider({ style }: { style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.divider, style]} />;
}

export function EmptyState({ icon, title, body, actionLabel, onAction }: { icon: IconName; title: string; body?: string; actionLabel?: string; onAction?: () => void }) {
  const s = useStyles();
  return (
    <View style={s.empty}>
      <IconWell icon={icon} size="lg" />
      <Text variant="cardTitle" align="center">
        {title}
      </Text>
      {body && (
        <Text variant="body" tone="muted" align="center">
          {body}
        </Text>
      )}
      {actionLabel && onAction && <Button label={actionLabel} onPress={onAction} size="sm" variant="dark" />}
    </View>
  );
}

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

/** Strings, numbers and interpolations ("Call {phone} now") must sit inside <Text> on native. */
function isPlainText(node: ReactNode): boolean {
  const items = Children.toArray(node);
  return items.length > 0 && items.every((c) => typeof c === 'string' || typeof c === 'number');
}

/** Tinted callout: offers, rules, errors. */
export function Notice({ tone = 'info', title, children, icon }: { tone?: NoticeTone; title?: string; children?: ReactNode; icon?: IconName }) {
  const t = useTheme();
  const s = useStyles();
  const palette = {
    info: { bg: t.colors.primarySoft, fg: 'accentText' as const, icon: 'info' as IconName },
    success: { bg: t.colors.successSoft, fg: 'success' as const, icon: 'success' as IconName },
    warning: { bg: t.colors.warningSoft, fg: 'warning' as const, icon: 'warning' as IconName },
    danger: { bg: t.colors.dangerSoft, fg: 'danger' as const, icon: 'error' as IconName },
  }[tone];
  return (
    <View style={[s.notice, { backgroundColor: palette.bg }]} accessibilityRole={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon ?? palette.icon} size={18} tone={palette.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        {!!title && <Text variant="metaStrong">{title}</Text>}
        {isPlainText(children) ? (
          <Text variant="meta" tone="muted">
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const t = useTheme();
  const s = useStyles();
  return (
    <View style={s.loading} accessibilityLabel={label ?? 'Loading'}>
      <ActivityIndicator color={t.colors.accent} />
      {label && (
        <Text variant="meta" tone="muted" style={{ marginTop: t.space.sm }}>
          {label}
        </Text>
      )}
    </View>
  );
}

export function Stack({ children, gap, style }: { children: ReactNode; gap?: keyof ReturnType<typeof useTheme>['space']; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[{ gap: t.space[gap ?? 'lg'] }, style]}>{children}</View>;
}

export function Row({ children, gap, style, between }: { children: ReactNode; gap?: keyof ReturnType<typeof useTheme>['space']; style?: ViewStyle; between?: boolean }) {
  const t = useTheme();
  const s = useStyles();
  return <View style={[s.row, { gap: t.space[gap ?? 'md'] }, between && { justifyContent: 'space-between' }, style]}>{children}</View>;
}
