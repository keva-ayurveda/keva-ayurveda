import { router } from 'expo-router';
import { useState } from 'react';
import { OrderRow } from '../../features/orders/OrderRow';
import { useOrders } from '../../features/orders/queries';
import { EmptyState, Header, Loading, Notice, Screen, Stack } from '../../ui';

export default function Orders() {
  const orders = useOrders();
  const [refreshing, setRefreshing] = useState(false);
  const header = <Header title="My orders" onBack={() => router.back()} />;

  return (
    <Screen
      header={header}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await orders.refetch();
        setRefreshing(false);
      }}
    >
      {orders.isLoading ? (
        <Loading />
      ) : orders.isError ? (
        <Notice tone="danger">We couldn’t load your orders. Pull down to try again.</Notice>
      ) : !orders.data?.length ? (
        <EmptyState icon="package" title="No orders yet" body="Your orders from the app and the website appear here." actionLabel="Go to store" onAction={() => router.replace('/store')} />
      ) : (
        <Stack gap="md">
          {orders.data.map((o) => (
            <OrderRow key={o.id} order={o} />
          ))}
        </Stack>
      )}
    </Screen>
  );
}
