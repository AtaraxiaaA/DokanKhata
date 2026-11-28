// react-query hooks for payments
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NewPaymentInput } from '@dokankhata/shared';
import { api, call } from '@/api/client';
import { refreshShop } from './shop-cache';

export function useRecordPayment(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewPaymentInput) =>
      call(api.shops[':shopId'].payments.$post({ param: { shopId: String(shopId) }, json: input })),
    onSuccess: () => refreshShop(qc, shopId),
  });
}

// which bills an amount would clear, oldest first. nothing is saved.
// the API needs an amount above 0, so with nothing typed we ask for 0.01 just to get `payable`
export function usePaymentPreview(
  shopId: number,
  shopCustomerId: number | undefined,
  amount: number,
) {
  return useQuery({
    queryKey: ['payments', shopId, 'preview', shopCustomerId, amount],
    queryFn: () =>
      call(
        api.shops[':shopId'].payments.preview.$get({
          param: { shopId: String(shopId) },
          query: {
            shopCustomerId: String(shopCustomerId),
            amount: String(amount > 0 ? amount : 0.01),
          },
        }),
      ),
    enabled: !!shopCustomerId,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export type PaymentsFilter = {
  method?: 'cash' | 'bkash' | 'nagad' | 'rocket';
  shopCustomerId?: string;
  from?: string;
  to?: string;
  limit?: string;
  offset?: string;
};

export function usePayments(shopId: number, filter: PaymentsFilter) {
  return useQuery({
    queryKey: ['payments', shopId, 'list', filter],
    queryFn: () =>
      call(
        api.shops[':shopId'].payments.$get({ param: { shopId: String(shopId) }, query: filter }),
      ),
    placeholderData: keepPreviousData,
  });
}

// one payment and the bills it cleared
export function usePayment(shopId: number, paymentId: number | null) {
  return useQuery({
    queryKey: ['payments', shopId, 'detail', paymentId],
    queryFn: () =>
      call(
        api.shops[':shopId'].payments[':paymentId'].$get({
          param: { shopId: String(shopId), paymentId: String(paymentId) },
        }),
      ),
    enabled: paymentId != null,
  });
}
