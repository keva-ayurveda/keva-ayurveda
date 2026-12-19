import type { Serviceability } from '@store/storefront-kit';
import { useAuth } from '@store/storefront-kit/react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { profileOf } from '../../features/auth/profile';
import { useCreateAddress } from '../../features/account/queries';
import { emptyAddress, phoneDigits, PINCODE_RE, toAddressInput, validateAddress, type AddressDraft, type AddressErrors } from '../../features/checkout/address-rules';
import { PhoneInput } from '../../features/checkout/PhoneInput';
import { selectAddress } from '../../features/checkout/selection';
import { api } from '../../lib/api';
import { Button, Checkbox, Header, Input, Notice, Row, Screen, Stack, Text } from '../../ui';

export default function AddAddress() {
  const { session } = useAuth();
  const me = profileOf(session?.user);
  const [draft, setDraft] = useState<AddressDraft>(() => emptyAddress(me.fullName, phoneDigits(me.phone)));
  const [errors, setErrors] = useState<AddressErrors>({});
  const [service, setService] = useState<Serviceability | null>(null);
  const [checking, setChecking] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const create = useCreateAddress();

  const set = <K extends keyof AddressDraft>(key: K, value: AddressDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Look up the PIN as soon as it is complete: fills city and state, and warns before checkout.
  useEffect(() => {
    const pin = draft.pincode.trim();
    if (!PINCODE_RE.test(pin)) {
      setService(null);
      return;
    }
    let live = true;
    setChecking(true);
    api.checkout
      .serviceability(pin)
      .then((r) => {
        if (!live) return;
        setService(r);
        setDraft((d) => ({ ...d, city: d.city || r.city || '', state: d.state || r.state || '' }));
      })
      .catch(() => live && setService(null))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [draft.pincode]);

  async function save() {
    const found = validateAddress(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaveError(null);
    try {
      const row = await create.mutateAsync(toAddressInput(draft));
      selectAddress(row.id);
      router.back();
    } catch {
      setSaveError('We couldn’t save this address. Please check it and try again.');
    }
  }

  return (
    <Screen
      header={<Header title="Add address" onBack={() => router.back()} />}
      footer={<Button label="Save address" block loading={create.isPending} onPress={() => void save()} />}
    >
      <Stack gap="lg">
        <Input label="Full name" value={draft.name} onChangeText={(v) => set('name', v)} error={errors.name} autoComplete="name" textContentType="name" />
        <PhoneInput value={draft.phone} onChangeText={(v) => set('phone', v)} error={errors.phone} />
        <Input label="House no., building, street" value={draft.line1} onChangeText={(v) => set('line1', v)} error={errors.line1} textContentType="streetAddressLine1" />
        <Input label="Area, landmark (optional)" value={draft.line2} onChangeText={(v) => set('line2', v)} textContentType="streetAddressLine2" />
        <Input
          label="PIN code"
          value={draft.pincode}
          onChangeText={(v) => set('pincode', v.replace(/\D/g, '').slice(0, 6))}
          error={errors.pincode}
          keyboardType="number-pad"
          textContentType="postalCode"
          hint={checking ? 'Checking delivery…' : service?.serviceable ? `We deliver here${service.cod ? ' · Cash on Delivery available' : ''}` : undefined}
        />
        {service && !service.serviceable && <Notice tone="warning">We can’t deliver to this PIN code yet. Please check it, or use a different address.</Notice>}
        <Row gap="md" style={{ alignItems: 'flex-start' }}>
          <Stack style={{ flex: 1 }}>
            <Input label="City" value={draft.city} onChangeText={(v) => set('city', v)} error={errors.city} textContentType="addressCity" />
          </Stack>
          <Stack style={{ flex: 1 }}>
            <Input label="State" value={draft.state} onChangeText={(v) => set('state', v)} error={errors.state} textContentType="addressState" />
          </Stack>
        </Row>
        <Pressable onPress={() => set('isDefault', !draft.isDefault)} accessibilityRole="checkbox" accessibilityState={{ checked: draft.isDefault }}>
          <Row gap="sm">
            <Checkbox checked={draft.isDefault} />
            <Text variant="body">Make this my default address</Text>
          </Row>
        </Pressable>
        {saveError && <Notice tone="danger">{saveError}</Notice>}
      </Stack>
    </Screen>
  );
}
