import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { makeStyles, ThemeProvider, themes, useTheme, type ColorRoles, type TypeRole } from '../../theme';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Eyebrow,
  Header,
  IconButton,
  Input,
  ListRow,
  Notice,
  Price,
  ProductCard,
  Row,
  Screen,
  SectionHeader,
  Sheet,
  Stack,
  Stepper,
  Text,
  Timeline,
} from '../../ui';

/**
 * The UI kit on one screen, under any theme. Open it at keva://dev/kit (or keva://dev/kit?theme=sandstone). Switching the chip at the top
 * re-renders every component in the other palette: no component knows which theme it is in.
 */
export default function KitScreen() {
  const { theme } = useLocalSearchParams<{ theme?: string }>();
  const [name, setName] = useState<keyof typeof themes>(theme && theme in themes ? (theme as keyof typeof themes) : 'keva');
  return (
    <ThemeProvider theme={themes[name]}>
      <Gallery name={name} onTheme={setName} />
    </ThemeProvider>
  );
}

const useStyles = makeStyles((t) => ({
  swatch: { width: 44, height: 44, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.border },
  swatchCell: { width: 72, gap: t.space.xxs, alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
}));

const SWATCHES: (keyof ColorRoles)[] = ['background', 'surface', 'muted', 'primary', 'primarySoft', 'accent', 'accentText', 'inverse', 'text', 'textMuted', 'danger', 'success', 'warning'];
const TYPE_ROLES: TypeRole[] = ['display', 'headline', 'title', 'section', 'cardTitle', 'productTitle', 'price', 'lead', 'body', 'bodyStrong', 'label', 'meta', 'caption', 'eyebrow', 'badge'];

function Gallery({ name, onTheme }: { name: keyof typeof themes; onTheme: (n: keyof typeof themes) => void }) {
  const t = useTheme();
  const s = useStyles();
  const [qty, setQty] = useState(1);
  const [sheet, setSheet] = useState(false);

  return (
    <Screen header={<Header title="UI kit" subtitle={`Theme: ${t.name}`} onBack={() => router.back()} />}>
      <Stack gap="2xl">
        <Row gap="sm">
          {(Object.keys(themes) as (keyof typeof themes)[]).map((k) => (
            <Chip key={k} label={k} active={k === name} onPress={() => onTheme(k)} />
          ))}
        </Row>

        <Stack gap="md">
          <SectionHeader title="Colour roles" />
          <Row gap="sm" style={s.wrap}>
            {SWATCHES.map((role) => (
              <View key={role} style={s.swatchCell}>
                <View style={[s.swatch, { backgroundColor: t.colors[role] }]} />
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {role}
                </Text>
              </View>
            ))}
          </Row>
        </Stack>

        <Stack gap="sm">
          <SectionHeader title="Type roles" />
          {TYPE_ROLES.map((role) => (
            <Text key={role} variant={role}>
              {role}
            </Text>
          ))}
          <Eyebrow>Eyebrow with rule</Eyebrow>
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Buttons" />
          <Button label="Primary" icon="bag" block />
          <Button label="Dark" variant="dark" block />
          <Row>
            <Button label="Outline" variant="outline" style={{ flex: 1 }} />
            <Button label="Soft" variant="soft" style={{ flex: 1 }} />
          </Row>
          <Row>
            <Button label="Small" size="sm" />
            <Button label="Ghost" variant="ghost" size="sm" />
            <Button label="Loading" size="sm" loading />
            <IconButton icon="bag" raised badge={3} accessibilityLabel="Cart" />
          </Row>
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Chips, badges, price, stepper" />
          <Row gap="sm" style={s.wrap}>
            <Chip label="Active" active />
            <Chip label="With icon" icon="pin" />
            <Chip label="Disabled" disabled />
          </Row>
          <Row gap="sm" style={s.wrap}>
            {(['sale', 'rx', 'neutral', 'soft', 'success', 'warning', 'danger'] as const).map((tone) => (
              <Badge key={tone} label={tone} tone={tone} />
            ))}
          </Row>
          <Row between>
            <Price amount={64900} compareAt={79900} />
            <Stepper value={qty} onChange={setQty} />
          </Row>
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Inputs" />
          <Input label="Label" placeholder="Placeholder" icon="search" />
          <Input label="With error" value="12345" error="Enter a valid 6-digit PIN code" />
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Cards and rows" />
          <Card>
            <ListRow icon="package" title="List row" subtitle="With a subtitle" />
          </Card>
          <Card tone="soft">
            <Text variant="bodyStrong">Soft card</Text>
          </Card>
          <Card tone="inverse">
            <Text variant="bodyStrong" tone="inverse">
              Inverse card
            </Text>
          </Card>
          <Row>
            <ProductCard title="Ashwagandha tablets" imageUrl={null} price={34900} compareAt={39900} badge={{ label: 'Sale', tone: 'sale' }} note="60 tablets" onPress={() => {}} onAdd={() => {}} />
            <ProductCard title="Kumkumadi oil" imageUrl={null} price={89900} badge={{ label: 'Rx', tone: 'rx' }} onPress={() => {}} />
          </Row>
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Notices" />
          {(['info', 'success', 'warning', 'danger'] as const).map((tone) => (
            <Notice key={tone} tone={tone} title={tone}>
              Body copy for a {tone} notice.
            </Notice>
          ))}
        </Stack>

        <Stack gap="md">
          <SectionHeader title="Timeline" />
          <Timeline
            steps={[
              { title: 'Order placed', detail: 'Sun 13 Dec, 9:40 pm', state: 'done' },
              { title: 'Packed', state: 'current' },
              { title: 'Delivered', state: 'todo' },
            ]}
          />
        </Stack>

        <EmptyState icon="bag" title="Empty state" body="With body copy and an action." actionLabel="Action" onAction={() => setSheet(true)} />
        <Button label="Open sheet" variant="outline" block onPress={() => setSheet(true)} />
      </Stack>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Bottom sheet" footer={<Button label="Done" block onPress={() => setSheet(false)} />}>
        <Text variant="body">Sheets hold pickers and short forms.</Text>
      </Sheet>
    </Screen>
  );
}
