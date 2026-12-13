import { router } from 'expo-router';
import { WelcomeCarousel } from '../../features/auth/WelcomeCarousel';

export default function Welcome() {
  return <WelcomeCarousel onStart={() => router.push('/sign-in')} />;
}
