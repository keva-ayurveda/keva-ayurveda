import { View } from 'react-native';
import { makeStyles } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface TimelineStep {
  title: string;
  detail?: string | null;
  state: 'done' | 'current' | 'todo';
}

const useStyles = makeStyles((t) => ({
  row: { flexDirection: 'row', gap: t.space.md },
  rail: { alignItems: 'center', width: 22 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: t.colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface },
  done: { backgroundColor: t.colors.inverse, borderColor: t.colors.inverse },
  current: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  line: { flex: 1, width: 2, minHeight: 18, backgroundColor: t.colors.border, marginVertical: 2 },
  lineDone: { backgroundColor: t.colors.inverse },
  body: { flex: 1, paddingBottom: t.space.lg, gap: 2 },
}));

/** Vertical progress list (order tracking, what happens next). */
export function Timeline({ steps }: { steps: TimelineStep[] }) {
  const s = useStyles();
  return (
    <View>
      {steps.map((step, i) => (
        <View key={`${step.title}-${i}`} style={s.row} accessibilityLabel={`${step.title}, ${step.state === 'done' ? 'done' : step.state === 'current' ? 'in progress' : 'pending'}`}>
          <View style={s.rail}>
            <View style={[s.dot, step.state === 'done' && s.done, step.state === 'current' && s.current]}>
              {step.state !== 'todo' && <Icon name="check" size={12} tone={step.state === 'done' ? 'textInverse' : 'text'} strokeWidth={3} />}
            </View>
            {i < steps.length - 1 && <View style={[s.line, step.state === 'done' && s.lineDone]} />}
          </View>
          <View style={s.body}>
            <Text variant="bodyStrong" tone={step.state === 'todo' ? 'muted' : 'default'}>
              {step.title}
            </Text>
            {step.detail && (
              <Text variant="meta" tone="muted">
                {step.detail}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}
