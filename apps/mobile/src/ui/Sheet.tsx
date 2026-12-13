import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, shadowStyle, useTheme } from '../theme';
import { Text } from './Text';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}

const useStyles = makeStyles((t) => ({
  scrim: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
  panel: {
    backgroundColor: t.colors.background,
    borderTopLeftRadius: t.radius.sheet,
    borderTopRightRadius: t.radius.sheet,
    maxHeight: '88%',
    paddingTop: t.space.sm,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.borderStrong, marginBottom: t.space.md },
  body: { paddingHorizontal: t.space.xl, gap: t.space.lg, paddingBottom: t.space.lg },
  footer: { paddingHorizontal: t.space.xl, paddingTop: t.space.sm },
}));

/** Bottom sheet over a dimmed screen. Tap outside or swipe the system back to close. */
export function Sheet({ visible, onClose, title, children, footer }: SheetProps) {
  const t = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[s.panel, shadowStyle(t, 'lift'), { paddingBottom: insets.bottom + t.space.sm }]} onPress={() => undefined}>
          <View style={s.grabber} />
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {title && <Text variant="section">{title}</Text>}
            {children}
          </ScrollView>
          {footer && <View style={s.footer}>{footer}</View>}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
