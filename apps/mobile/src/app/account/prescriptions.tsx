import { router } from 'expo-router';
import { useState } from 'react';
import { prescriptionStatusLabel } from '../../features/prescriptions/upload-rules';
import { usePrescriptions } from '../../features/shop/queries';
import { Badge, Button, Card, EmptyState, Header, IconWell, Loading, Notice, Row, Screen, Stack, Text } from '../../ui';

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Prescriptions() {
  const { data, isLoading, refetch } = usePrescriptions();
  const [refreshing, setRefreshing] = useState(false);
  const off = data?.mode === 'off';
  const upload = () => router.push('/prescriptions/upload');

  return (
    <Screen
      header={<Header title="Prescriptions" onBack={() => router.back()} />}
      footer={data?.items.length && !off ? <Button label="Upload prescription" icon="upload" block onPress={upload} /> : undefined}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await refetch();
        setRefreshing(false);
      }}
    >
      {isLoading ? (
        <Loading />
      ) : !data?.items.length ? (
        off ? (
          <EmptyState icon="document" title="No prescriptions" body="You don’t need to upload one for any of our products right now." />
        ) : (
          <EmptyState icon="document" title="No prescriptions yet" body="Upload one for prescription-only medicines. Our pharmacist checks it before your order ships." actionLabel="Upload prescription" onAction={upload} />
        )
      ) : (
        <Stack gap="md">
          {off && <Notice tone="info">Prescription checks are switched off right now.</Notice>}
          {data.items.map((p) => {
            const status = prescriptionStatusLabel(p.status, p.usable);
            return (
              <Card key={p.id}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <IconWell icon="document" />
                  <Stack gap="xxs" style={{ flex: 1 }}>
                    <Row between>
                      <Text variant="bodyStrong">Uploaded {shortDate(p.createdAt)}</Text>
                      <Badge label={status.label} tone={status.tone} />
                    </Row>
                    {p.validUntil && p.status === 'approved' && (
                      <Text variant="meta" tone="muted">
                        Valid until {shortDate(p.validUntil)}
                      </Text>
                    )}
                    {p.orderNumber && (
                      <Text variant="meta" tone="muted">
                        Used for order #{p.orderNumber}
                      </Text>
                    )}
                    {p.rejectionReason && (
                      <Text variant="meta" tone="danger">
                        {p.rejectionReason}
                      </Text>
                    )}
                  </Stack>
                </Row>
              </Card>
            );
          })}
        </Stack>
      )}
    </Screen>
  );
}
