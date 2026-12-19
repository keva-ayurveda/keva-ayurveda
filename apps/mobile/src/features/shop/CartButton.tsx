import { router } from 'expo-router';
import { useCart } from '../../lib/cart-context';
import { IconButton } from '../../ui';

export function CartButton({ raised = true }: { raised?: boolean }) {
  const { count } = useCart();
  return <IconButton icon="bag" raised={raised} badge={count} onPress={() => router.push('/cart')} accessibilityLabel="Cart" />;
}
