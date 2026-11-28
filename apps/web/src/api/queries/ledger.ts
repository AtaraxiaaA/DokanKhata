import { useQuery } from '@tanstack/react-query';
import { api, call } from '@/api/client';

// a customer's khata page: every sale, payment and adjustment with a running balance
export function useLedger(shopId: number, shopCustomerId: number) {
  return useQuery({
    queryKey: ['ledger', shopId, shopCustomerId],
    queryFn: () =>
      call(
        api.shops[':shopId'].ledger[':shopCustomerId'].$get({
          param: { shopId: String(shopId), shopCustomerId: String(shopCustomerId) },
        }),
      ),
  });
}
