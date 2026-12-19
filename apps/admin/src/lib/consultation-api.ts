/** Consultation module (client-owned): admin client for the fees section. Amounts are integer paise. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export interface ConsultationFeesView {
  /** Null until the `consultation` settings row exists. */
  clinicFee: number | null;
  onlineFee: number | null;
  /** The `consultation_payments` flag; only the developer changes it. */
  paymentsEnabled: boolean;
}

const KEY = ['consultation', 'fees'] as const;

export function useConsultationFees() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<ConsultationFeesView>('/v1/admin/consultation/fees'),
  });
}

export function useSaveConsultationFees() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fees: { clinicFee: number; onlineFee: number }) =>
      api.put<ConsultationFeesView>('/v1/admin/consultation/fees', fees),
    onSuccess: (saved) => qc.setQueryData(KEY, saved),
  });
}
