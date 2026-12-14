import type { PaymentMethod, Serviceability } from '@store/storefront-kit';
import { inr } from '@store/storefront-kit';
import { newIdempotencyKey, useAuth } from '@store/storefront-kit/react';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { brand } from '../../brand';
import { useAddresses } from '../../features/account/queries';
import { profileOf } from '../../features/auth/profile';
import { TotalsCard } from '../../features/cart/TotalsCard';
import { addressLine } from '../../features/checkout/address-rules';
import { selectAddress, useSelectedAddressId } from '../../features/checkout/selection';
import { orderKeys } from '../../features/orders/queries';
import { PrescriptionCard } from '../../features/prescriptions/PrescriptionCard';
import { usePrescriptionGate, usePrescriptions } from '../../features/shop/queries';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart-context';
import { placeNativeOrder } from '../../lib/payment';
import { makeStyles, useTheme } from '../../theme';
import { Button, Card, EmptyState, Header, IconWell, Input, Loading, Notice, Radio, Row, Screen, SectionHeader, Stack, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  option: { flexDirection: 'row', alignItems: 'center', gap: t.space.md },
  optionBody: { flex: 1, gap: 2 },
}));

export default function Checkout() {
  const s = useStyles();
  const theme = useTheme();
  const qc = useQueryClient();
  const { session, accessToken } = useAuth();
  const me = profileOf(session?.user);
  const { cart, ref, refresh, clear } = useCart();
  const addresses = useAddresses();
  const rxGate = usePrescriptionGate();
  const prescriptions = usePrescriptions();
  const selectedId = useSelectedAddressId();

  const [email, setEmail] = useState(me.email);
  const [method, setMethod] = useState<PaymentMethod>('prepaid');
  const [rxId, setRxId] = useState<string | null>(null);
  const [service, setService] = useState<Serviceability | null>(null);
  const [placing, setPlacing] = useState(false);
  const [message, setMessage] = useState<{ tone: 'danger' | 'warning'; text: string } | null>(null);
  // One key per attempt: a double tap or a retry after closing the sheet can't create two orders.
  const keyRef = useRef(newIdempotencyKey());
  const resetKey = () => (keyRef.current = newIdempotencyKey());

  const list = addresses.data ?? [];
  const address = list.find((a) => a.id === selectedId) ?? list[0] ?? null;
  const needsRx = rxGate && !!cart?.lines.some((l) => l.rxRequired);
  const usableRx = useMemo(() => (prescriptions.data?.items ?? []).filter((p) => p.usable), [prescriptions.data]);

  // Default to the newest usable prescription.
  useEffect(() => {
    if (needsRx && !rxId && usableRx[0]) setRxId(usableRx[0].id);
  }, [needsRx, rxId, usableRx]);

  // Serviceability decides whether COD is offered for this PIN.
  useEffect(() => {
    if (!address) return setService(null);
    let live = true;
    api.checkout
      .serviceability(address.pincode)
      .then((r) => live && setService(r))
      .catch(() => live && setService(null));
    return () => {
      live = false;
    };
  }, [address?.pincode]);

  // Totals depend on the method (COD fee or advance, prepaid free shipping).
  useEffect(() => {
    void refresh(method);
  }, [method, refresh]);

  const codOffered = !!cart?.totals.config.codEnabled && service?.cod !== false;
  useEffect(() => {
    if (method === 'cod' && !codOffered) setMethod('prepaid');
  }, [codOffered, method]);

  if (!cart || !ref) {
    return (
      <Screen header={<Header title="Checkout" onBack={() => router.back()} />}>
        <EmptyState icon="bag" title="Your cart is empty" actionLabel="Go to store" onAction={() => router.replace('/store')} />
      </Screen>
    );
  }

  const emailOk = /.+@.+\..+/.test(email.trim());
  const blocked = !address || !emailOk || (needsRx && !rxId) || service?.serviceable === false;

  async function place() {
    if (!cart || !ref || !address || !accessToken) return;
    setPlacing(true);
    setMessage(null);
    const outcome = await placeNativeOrder({
      checkout: {
        cartId: cart.id,
        email: email.trim(),
        phone: address.phone ?? me.phone,
        shippingAddress: {
          name: address.name ?? me.fullName,
          phone: address.phone ?? me.phone,
          line1: address.line1,
          line2: address.line2,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
          country: address.country || 'IN',
        },
        paymentMethod: method,
        code: cart.discountCode,
        ...(needsRx && rxId ? { prescriptionId: rxId } : {}),
      },
      cartToken: ref.token,
      idempotencyKey: keyRef.current,
      bearer: accessToken,
      brandName: brand.name,
      themeColor: theme.colors.inverse,
      prefill: { name: me.fullName, email: email.trim(), contact: me.phone },
    });
    setPlacing(false);

    if (outcome.status === 'confirmed') {
      await clear();
      resetKey();
      void qc.invalidateQueries({ queryKey: orderKeys.list });
      router.replace({ pathname: '/order/[id]', params: { id: outcome.order.orderId, placed: '1' } });
      return;
    }
    if (outcome.status === 'dismissed') {
      setMessage({ tone: 'warning', text: outcome.message });
      return;
    }
    resetKey();
    if (outcome.switchTo) setMethod(outcome.switchTo);
    if (outcome.clearCart) await clear();
    setMessage({ tone: 'danger', text: outcome.message });
  }

  const payable = method === 'cod' && cart.totals.codAmount > 0 ? cart.totals.codAmount : cart.totals.totalAmount;
  const cta = method === 'cod' ? (cart.totals.codAmount > 0 ? `Pay ${inr(cart.totals.codAmount)} advance` : 'Place order') : `Pay ${inr(payable)}`;

  return (
    <Screen
      header={<Header title="Checkout" onBack={() => router.back()} />}
      footer={<Button label={cta} icon={method === 'cod' && !cart.totals.codAmount ? 'check' : 'lock'} block loading={placing} disabled={blocked} onPress={() => void place()} />}
    >
      <Stack gap="xl">
        <Stack gap="md">
          <SectionHeader title="Deliver to" actionLabel={list.length ? 'Add new' : undefined} onAction={() => router.push('/checkout/address')} />
          {addresses.isLoading ? (
            <Loading />
          ) : list.length === 0 ? (
            <Card tone="soft" onPress={() => router.push('/checkout/address')} accessibilityLabel="Add a delivery address">
              <Row>
                <IconWell icon="pin" />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  Add a delivery address
                </Text>
              </Row>
            </Card>
          ) : (
            list.map((a) => (
              <Card key={a.id} selected={a.id === address?.id} onPress={() => {
                selectAddress(a.id);
                resetKey();
              }} accessibilityLabel={`Deliver to ${a.name ?? ''}`}>
                <View style={s.option}>
                  <Radio selected={a.id === address?.id} />
                  <View style={s.optionBody}>
                    <Text variant="bodyStrong">{a.name ?? me.fullName}</Text>
                    <Text variant="meta" tone="muted">
                      {addressLine(a)}
                    </Text>
                    {a.phone && (
                      <Text variant="meta" tone="muted">
                        {a.phone}
                      </Text>
                    )}
                  </View>
                </View>
              </Card>
            ))
          )}
          {service && !service.serviceable && <Notice tone="warning">We can’t deliver to this PIN code yet. Please choose a different address.</Notice>}
        </Stack>

        <Input label="Email for order updates" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={email && !emailOk ? 'Enter a valid email' : null} />

        {needsRx && (
          <PrescriptionCard
            selectedId={rxId}
            onSelect={(id) => {
              setRxId(id);
              resetKey();
            }}
          />
        )}

        <Stack gap="md">
          <SectionHeader title="Payment" />
          <Card selected={method === 'prepaid'} onPress={() => {
            setMethod('prepaid');
            resetKey();
          }} accessibilityLabel="Pay online">
            <View style={s.option}>
              <Radio selected={method === 'prepaid'} />
              <View style={s.optionBody}>
                <Text variant="bodyStrong">Pay online</Text>
                <Text variant="meta" tone="muted">
                  UPI, cards, net banking and wallets via Razorpay
                </Text>
              </View>
              <IconWell icon="card" />
            </View>
          </Card>
          {codOffered && (
            <Card selected={method === 'cod'} onPress={() => {
              setMethod('cod');
              resetKey();
            }} accessibilityLabel="Cash on delivery">
              <View style={s.option}>
                <Radio selected={method === 'cod'} />
                <View style={s.optionBody}>
                  <Text variant="bodyStrong">Cash on Delivery</Text>
                  <Text variant="meta" tone="muted">
                    {cart.totals.config.codAdvanceAmount > 0 ? `${inr(cart.totals.config.codAdvanceAmount)} advance online, the rest on delivery` : 'Pay when your order arrives'}
                  </Text>
                </View>
                <IconWell icon="wallet" />
              </View>
            </Card>
          )}
        </Stack>

        {message && <Notice tone={message.tone}>{message.text}</Notice>}

        <TotalsCard totals={cart.totals} itemCount={cart.itemCount} method={method} />

        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <Text variant="meta" tone="muted" align="center">
            Edit cart
          </Text>
        </Pressable>
      </Stack>
    </Screen>
  );
}
