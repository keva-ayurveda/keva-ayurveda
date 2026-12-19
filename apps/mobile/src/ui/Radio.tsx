import { View } from 'react-native';
import { makeStyles } from '../theme';
import { Icon } from './Icon';

const useStyles = makeStyles((t) => ({
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: t.colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  on: { borderColor: t.colors.inverse, borderWidth: 6 },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: t.colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: t.colors.inverse, borderColor: t.colors.inverse },
}));

export function Radio({ selected }: { selected: boolean }) {
  const s = useStyles();
  return <View style={[s.radio, selected && s.on]} />;
}

export function Checkbox({ checked }: { checked: boolean }) {
  const s = useStyles();
  return <View style={[s.check, checked && s.checkOn]}>{checked && <Icon name="check" size={14} tone="textInverse" strokeWidth={2.6} />}</View>;
}
