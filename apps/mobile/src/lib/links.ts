import { Linking } from 'react-native';

export const openWhatsApp = (number: string, text?: string) =>
  void Linking.openURL(`https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`);

export const call = (e164: string) => void Linking.openURL(`tel:${e164}`);

export const email = (address: string) => void Linking.openURL(`mailto:${address}`);
