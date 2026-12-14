import { useAuth } from '@store/storefront-kit/react';
import { useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { brand } from '../../brand';
import { uploadPrescription, UploadError, type PickedFile } from '../../features/prescriptions/upload';
import { shopKeys } from '../../features/shop/queries';
import { makeStyles } from '../../theme';
import { Button, Card, Header, Icon, IconWell, ListRow, Notice, Screen, Stack, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  rows: { paddingHorizontal: t.space.lg },
  tip: { flexDirection: 'row', gap: t.space.md, alignItems: 'center' },
  preview: { height: 260, borderRadius: t.radius.lg, backgroundColor: t.colors.muted, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
}));

export default function UploadPrescription() {
  const s = useStyles();
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fromCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera access is off', 'Allow camera access in Settings, or choose a photo from your library.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (!res.canceled) take(res.assets[0]!);
  }

  async function fromLibrary() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!res.canceled) take(res.assets[0]!);
  }

  function take(a: ImagePicker.ImagePickerAsset) {
    setError(null);
    setFile({ uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', width: a.width, height: a.height, size: a.fileSize, name: a.fileName });
  }

  async function fromFiles() {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled) return;
    const a = res.assets[0]!;
    setError(null);
    setFile({ uri: a.uri, mimeType: a.mimeType ?? null, name: a.name, size: a.size });
  }

  async function submit() {
    if (!file || !accessToken) return;
    setBusy(true);
    setError(null);
    try {
      await uploadPrescription(file, accessToken);
      await qc.invalidateQueries({ queryKey: shopKeys.prescriptions });
      router.back();
    } catch (err) {
      setError(err instanceof UploadError ? err.message : 'Something went wrong while uploading. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const isPdf = file?.mimeType === 'application/pdf';

  return (
    <Screen
      header={<Header title="Upload prescription" onBack={() => router.back()} />}
      footer={
        file ? (
          <Stack gap="sm">
            <Button label="Upload prescription" icon="upload" block loading={busy} onPress={() => void submit()} />
            <Button label="Choose another" variant="ghost" block disabled={busy} onPress={() => setFile(null)} />
          </Stack>
        ) : undefined
      }
    >
      <Stack gap="xl">
        <Text variant="lead" tone="muted">
          A clear photo of a prescription from a registered doctor. Our pharmacist checks it before your order ships.
        </Text>

        {file ? (
          <View style={s.preview}>
            {isPdf ? (
              <Stack gap="sm" style={{ alignItems: 'center' }}>
                <Icon name="document" size={40} tone="accentText" />
                <Text variant="bodyStrong" numberOfLines={1}>
                  {file.name ?? 'Prescription.pdf'}
                </Text>
              </Stack>
            ) : (
              <Image source={{ uri: file.uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
            )}
          </View>
        ) : (
          <Card padded={false}>
            <View style={s.rows}>
              <ListRow icon="camera" title="Take a photo" subtitle="Lay it flat in good light" onPress={() => void fromCamera()} />
              <ListRow icon="image" title="Choose from photos" subtitle="JPG, PNG or WebP" onPress={() => void fromLibrary()} />
              <ListRow icon="document" title="Upload a PDF" subtitle="Up to 10 MB" onPress={() => void fromFiles()} />
            </View>
          </Card>
        )}

        {error && <Notice tone="danger">{error}</Notice>}

        <Card tone="soft">
          <Stack gap="md">
            {[
              { icon: 'doctor' as const, text: 'Doctor’s name, registration number and signature visible' },
              { icon: 'user' as const, text: 'Patient’s name and the medicines clearly readable' },
              { icon: 'lock' as const, text: 'Stored privately; only our pharmacist sees it' },
            ].map((r) => (
              <View key={r.text} style={s.tip}>
                <IconWell icon={r.icon} />
                <Text variant="meta" style={{ flex: 1 }}>
                  {r.text}
                </Text>
              </View>
            ))}
          </Stack>
        </Card>

        <Text variant="meta" tone="muted" align="center">
          No prescription? Book a consultation with a {brand.name} doctor from the Care tab.
        </Text>
      </Stack>
    </Screen>
  );
}
