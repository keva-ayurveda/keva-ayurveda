import type { SavedAddress } from '@store/storefront-kit';
import { useAuth } from '@store/storefront-kit/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { toAddressInput } from '../checkout/address-rules';

export const accountKeys = {
  addresses: ['addresses'] as const,
};

/** Saved addresses, default first (the API orders them). */
export function useAddresses() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: accountKeys.addresses,
    queryFn: () => api.account.addresses(accessToken!),
    enabled: !!accessToken,
  });
}

export function useCreateAddress() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReturnType<typeof toAddressInput>) =>
      api.request<SavedAddress>('/v1/account/addresses', { bearer: accessToken!, body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.addresses }),
  });
}

export function useDeleteAddress() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request<void>(`/v1/account/addresses/${id}`, { bearer: accessToken!, method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.addresses }),
  });
}
