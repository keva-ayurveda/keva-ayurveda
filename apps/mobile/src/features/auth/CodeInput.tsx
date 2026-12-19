import { useRef } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { makeStyles, textStyle, useTheme } from '../../theme';
import { Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  row: { flexDirection: 'row', gap: t.space.sm },
  box: {
    flex: 1,
    height: 56,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { backgroundColor: t.colors.primarySoft, borderColor: t.colors.accent },
  active: { borderColor: t.colors.inverse, borderWidth: 1.5 },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },
}));

/** Six boxes over one hidden field, so iOS "From Messages" autofill and paste both work. */
export function CodeInput({ value, onChange, length = 6, disabled }: { value: string; onChange: (v: string) => void; length?: number; disabled?: boolean }) {
  const t = useTheme();
  const s = useStyles();
  const input = useRef<TextInputInstance>(null);
  return (
    <Pressable onPress={() => input.current?.focus()} accessibilityLabel={`One-time code, ${value.length} of ${length} digits entered`}>
      <Text variant="metaStrong" style={{ marginBottom: t.space.xs }}>
        One-time code
      </Text>
      <View style={s.row}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[s.box, !!value[i] && s.filled, i === value.length && s.active]}>
            <Text style={textStyle(t, 'price')}>{value[i] ?? ''}</Text>
          </View>
        ))}
      </View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChange}
        maxLength={length}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        autoFocus
        editable={!disabled}
        style={s.hidden}
      />
    </Pressable>
  );
}
