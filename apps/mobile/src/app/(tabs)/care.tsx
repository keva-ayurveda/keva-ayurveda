import type { ApiError } from '@store/storefront-kit';
import { useAuth } from '@store/storefront-kit/react';
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { bookingTopics, brand } from '../../brand';
import { profileOf } from '../../features/auth/profile';
import { nextDays } from '../../features/care/dates';
import { normalisePhone, phoneDigits } from '../../features/checkout/address-rules';
import { PhoneInput } from '../../features/checkout/PhoneInput';
import { api } from '../../lib/api';
import { call, openWhatsApp } from '../../lib/links';
import { makeStyles } from '../../theme';
import { Button, Card, Chip, Eyebrow, Header, IconWell, Input, Notice, Row, Screen, SectionHeader, Stack, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  chips: { gap: t.space.sm, paddingRight: t.space.lg },
  day: {
    width: 58,
    paddingVertical: t.space.md,
    borderRadius: t.radius.lg,
    alignItems: 'center',
    gap: 2,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  dayOn: { backgroundColor: t.colors.inverse, borderColor: t.colors.inverse },
  bleed: { marginHorizontal: -t.space.xl, paddingLeft: t.space.xl },
}));

export default function Care() {
  const s = useStyles();
  const params = useLocalSearchParams<{ topic?: string }>();
  const { session } = useAuth();
  const me = profileOf(session?.user);
  const days = useMemo(() => nextDays(14), []);

  const topics = useMemo<string[]>(
    () => (params.topic && !(bookingTopics as readonly string[]).includes(params.topic) ? [params.topic, ...bookingTopics] : [...bookingTopics]),
    [params.topic],
  );
  const [topic, setTopic] = useState<string>(params.topic ?? bookingTopics[0]);
  const [date, setDate] = useState<string | null>(null);
  const [location, setLocation] = useState<string>(brand.clinics[0]);
  const [name, setName] = useState(me.fullName);
  const [phone, setPhone] = useState(phoneDigits(me.phone));
  const [done, setDone] = useState(false);

  // Home's speciality tiles open this tab with a topic.
  useEffect(() => {
    if (params.topic) {
      setTopic(params.topic);
      setDone(false);
    }
  }, [params.topic]);

  const book = useMutation({
    mutationFn: () =>
      api.appointments.create({
        name: name.trim(),
        phone: normalisePhone(phone) ?? phone,
        email: me.email || undefined,
        topic,
        location,
        preferredDate: date ?? undefined,
      }),
    onSuccess: () => setDone(true),
  });

  const phoneOk = !!normalisePhone(phone);
  const err = book.error as Partial<ApiError> | null;
  const errorText = err
    ? err.status === 404
      ? `Online booking is paused right now. Please call or WhatsApp us to book.`
      : err.status === 400
        ? 'Please check your name and phone number.'
        : 'We couldn’t send your request. Please try again, or call us.'
    : null;

  if (done) {
    return (
      <Screen header={<Header title="Care" large />} tabBarSpace>
        <Stack gap="xl">
          <Card tone="inverse">
            <Stack gap="md">
              <IconWell icon="success" inverse size="lg" />
              <Text variant="title" tone="inverse">
                Request sent
              </Text>
              <Text variant="body" tone="inverseMuted">
                Our team will call {normalisePhone(phone) ?? phone} to confirm your {topic.toLowerCase()} visit at {location}
                {date ? ` on ${days.find((d) => d.iso === date)?.day} ${days.find((d) => d.iso === date)?.month}` : ''}. {brand.hours}.
              </Text>
            </Stack>
          </Card>
          <Row>
            <Button label="WhatsApp" icon="chat" variant="outline" style={{ flex: 1 }} onPress={() => openWhatsApp(brand.whatsappBooking, `Hi, I just requested a ${topic} appointment at ${location}.`)} />
            <Button label="Call" icon="phone" variant="outline" style={{ flex: 1 }} onPress={() => call(brand.phone.consult)} />
          </Row>
          <Button label="Book another" variant="ghost" onPress={() => { book.reset(); setDone(false); }} />
        </Stack>
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title="Book a consultation" subtitle="Visit a Keva doctor at a clinic near you" large />}
      tabBarSpace
    >
      <Stack gap="xl">
        <Stack gap="md">
          <Eyebrow>What is it about?</Eyebrow>
          <View style={s.bleed}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {topics.map((t) => (
                <Chip key={t} label={t} active={t === topic} onPress={() => setTopic(t)} />
              ))}
            </ScrollView>
          </View>
        </Stack>

        <Stack gap="md">
          <Eyebrow>Clinic</Eyebrow>
          <Row gap="sm" style={{ flexWrap: 'wrap' }}>
            {brand.clinics.map((c) => (
              <Chip key={c} label={c} icon="pin" active={c === location} onPress={() => setLocation(c)} />
            ))}
          </Row>
        </Stack>

        <Stack gap="md">
          <Eyebrow>Preferred day (optional)</Eyebrow>
          <View style={s.bleed}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {days.map((d) => {
                const on = d.iso === date;
                return (
                  <Pressable key={d.iso} style={[s.day, on && s.dayOn]} onPress={() => setDate(on ? null : d.iso)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${d.weekday} ${d.day} ${d.month}`}>
                    <Text variant="meta" tone={on ? 'inverseMuted' : 'muted'}>
                      {d.weekday}
                    </Text>
                    <Text variant="cardTitle" tone={on ? 'inverse' : 'default'}>
                      {d.day}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Stack>

        <Stack gap="md">
          <Input label="Patient name" value={name} onChangeText={setName} autoComplete="name" />
          <PhoneInput value={phone} onChangeText={setPhone} error={phone && !phoneOk ? 'Enter a 10-digit mobile number' : null} />
        </Stack>

        {errorText && <Notice tone="danger">{errorText}</Notice>}

        <Button label="Request appointment" icon="calendar" block loading={book.isPending} disabled={name.trim().length < 2 || !phoneOk} onPress={() => book.mutate()} />
        <Text variant="meta" tone="muted" align="center">
          We’ll call to confirm a time. No payment needed now.
        </Text>

        <Stack gap="md">
          <SectionHeader title="Prefer to talk?" />
          <Card>
            <Stack gap="md">
              <Row>
                <IconWell icon="phone" />
                <Stack gap="xxs" style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Consultations</Text>
                  <Text variant="meta" tone="muted">
                    {brand.hours}
                  </Text>
                </Stack>
                <Button label="Call" size="sm" variant="soft" onPress={() => call(brand.phone.consult)} />
              </Row>
              <Row>
                <IconWell icon="chat" />
                <Stack gap="xxs" style={{ flex: 1 }}>
                  <Text variant="bodyStrong">WhatsApp</Text>
                  <Text variant="meta" tone="muted">
                    Book or ask a question
                  </Text>
                </Stack>
                <Button label="Chat" size="sm" variant="soft" onPress={() => openWhatsApp(brand.whatsappBooking)} />
              </Row>
            </Stack>
          </Card>
        </Stack>
      </Stack>
    </Screen>
  );
}
