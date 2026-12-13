import { router } from 'expo-router';
import { Alert, Pressable } from 'react-native';
import { useAddresses, useDeleteAddress } from '../../features/account/queries';
import { addressLine } from '../../features/checkout/address-rules';
import { Badge, Button, Card, EmptyState, Header, Icon, IconWell, Loading, Row, Screen, Stack, Text } from '../../ui';

export default function Addresses() {
  const addresses = useAddresses();
  const remove = useDeleteAddress();
  const add = () => router.push('/checkout/address');

  const confirmDelete = (id: string) =>
    Alert.alert('Remove this address?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(id) },
    ]);

  return (
    <Screen header={<Header title="Saved addresses" onBack={() => router.back()} />} footer={addresses.data?.length ? <Button label="Add address" icon="plus" variant="outline" block onPress={add} /> : undefined}>
      {addresses.isLoading ? (
        <Loading />
      ) : !addresses.data?.length ? (
        <EmptyState icon="pin" title="No saved addresses" body="Addresses you use at checkout are saved here." actionLabel="Add address" onAction={add} />
      ) : (
        <Stack gap="md">
          {addresses.data.map((a) => (
            <Card key={a.id}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconWell icon="pin" />
                <Stack gap="xxs" style={{ flex: 1 }}>
                  <Row gap="sm">
                    <Text variant="bodyStrong">{a.name ?? 'Address'}</Text>
                    {a.isDefault && <Badge label="Default" tone="soft" />}
                  </Row>
                  <Text variant="meta" tone="muted">
                    {addressLine(a)}
                  </Text>
                  {a.phone && (
                    <Text variant="meta" tone="muted">
                      {a.phone}
                    </Text>
                  )}
                </Stack>
                <Pressable onPress={() => confirmDelete(a.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove address">
                  <Icon name="trash" size={18} tone="textMuted" />
                </Pressable>
              </Row>
            </Card>
          ))}
        </Stack>
      )}
    </Screen>
  );
}
