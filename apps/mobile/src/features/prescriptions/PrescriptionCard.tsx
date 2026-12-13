import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { makeStyles } from '../../theme';
import { Badge, Button, Card, IconWell, Radio, Row, Stack, Text } from '../../ui';
import { usePrescriptions } from '../shop/queries';
import { prescriptionStatusLabel } from './upload-rules';

const useStyles = makeStyles((t) => ({
  option: { flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingVertical: t.space.sm },
}));

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The cart's and checkout's prescription block. Without `onSelect` it is a summary with an upload
 * link; with it, the shopper picks which usable prescription to attach to this order.
 */
export function PrescriptionCard({ selectedId, onSelect }: { selectedId?: string | null; onSelect?: (id: string) => void }) {
  const s = useStyles();
  const { data, isLoading } = usePrescriptions();
  const usable = (data?.items ?? []).filter((p) => p.usable);
  const approvedOnly = data?.mode === 'approved';

  return (
    <Card tone={usable.length ? 'surface' : 'soft'}>
      <Stack gap="md">
        <Row>
          <IconWell icon="document" />
          <Stack gap="xxs" style={{ flex: 1 }}>
            <Text variant="bodyStrong">Prescription needed</Text>
            <Text variant="meta" tone="muted">
              {isLoading
                ? 'Checking your prescriptions…'
                : usable.length
                  ? onSelect
                    ? 'Choose the one for this order.'
                    : `${usable.length} on file you can use for this order.`
                  : approvedOnly
                    ? 'Upload one now. Our pharmacist approves it before you can check out.'
                    : 'Upload one now. Our pharmacist checks it before your order ships.'}
            </Text>
          </Stack>
        </Row>

        {onSelect &&
          usable.map((p) => {
            const status = prescriptionStatusLabel(p.status, p.usable);
            return (
              <Pressable key={p.id} style={s.option} onPress={() => onSelect(p.id)} accessibilityRole="radio" accessibilityState={{ selected: selectedId === p.id }}>
                <Radio selected={selectedId === p.id} />
                <View style={{ flex: 1 }}>
                  <Text variant="metaStrong">Uploaded {shortDate(p.createdAt)}</Text>
                  {p.validUntil && (
                    <Text variant="meta" tone="muted">
                      Valid until {shortDate(p.validUntil)}
                    </Text>
                  )}
                </View>
                <Badge label={status.label} tone={status.tone} />
              </Pressable>
            );
          })}

        <Button
          label={usable.length ? 'Upload another' : 'Upload prescription'}
          icon="upload"
          size="sm"
          variant={usable.length ? 'outline' : 'primary'}
          onPress={() => router.push('/prescriptions/upload')}
        />
      </Stack>
    </Card>
  );
}
