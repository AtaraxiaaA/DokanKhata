import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NewSaleInput } from '@dokankhata/shared';
import { api, call } from '@/api/client';
import { refreshShop } from './shop-cache';

// records a sale, then refetches balances and stock
export function useCreateSale(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewSaleInput) =>
      call(api.shops[':shopId'].sales.$post({ param: { shopId: String(shopId) }, json: input })),
    onSuccess: () => refreshShop(qc, shopId),
  });
}

export type SalesFilter = {
  status?: 'open' | 'partially_paid' | 'paid' | 'overdue' | 'disputed' | 'written_off';
  shopCustomerId?: string;
  unpaid?: '1';
  from?: string;
  to?: string;
  limit?: string;
  offset?: string;
};

export function useSales(shopId: number, filter: SalesFilter) {
  return useQuery({
    queryKey: ['sales', shopId, 'list', filter],
    queryFn: () =>
      call(api.shops[':shopId'].sales.$get({ param: { shopId: String(shopId) }, query: filter })),
    placeholderData: keepPreviousData,
  });
}

// one bill: items, the payments that cleared it, adjustments, disputes
export function useSale(shopId: number, saleId: number | null) {
  return useQuery({
    queryKey: ['sales', shopId, 'detail', saleId],
    queryFn: () =>
      call(
        api.shops[':shopId'].sales[':saleId'].$get({
          param: { shopId: String(shopId), saleId: String(saleId) },
        }),
      ),
    enabled: saleId != null,
  });
}

export function useExtendDueDate(shopId: number, saleId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dueDate: string) =>
      call(
        api.shops[':shopId'].sales[':saleId']['due-date'].$patch({
          param: { shopId: String(shopId), saleId: String(saleId) },
          json: { dueDate },
        }),
      ),
    onSuccess: () => refreshShop(qc, shopId),
  });
}
