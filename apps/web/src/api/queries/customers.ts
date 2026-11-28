// react-query hooks for customers. one file like this per API module,
// and put every input in the query key so the cache doesn't mix things up
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PHONE_REGEX, type NewCustomerInput, type UpdateAccountInput } from '@dokankhata/shared';
import { api, call } from '@/api/client';
import { refreshShop } from './shop-cache';

export const customerKeys = {
  all: (shopId: number) => ['customers', shopId] as const,
  list: (shopId: number, q: Record<string, string | undefined>) =>
    ['customers', shopId, 'list', q] as const,
  lookup: (shopId: number, phone: string) => ['customers', shopId, 'lookup', phone] as const,
  detail: (shopId: number, id: number) => ['customers', shopId, 'detail', id] as const,
};

export function useCustomers(
  shopId: number,
  query: {
    q?: string;
    owing?: '1';
    status?: 'active' | 'blocked' | 'closed';
    limit?: string;
    offset?: string;
  } = {},
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: customerKeys.list(shopId, query),
    queryFn: () =>
      call(api.shops[':shopId'].customers.$get({ param: { shopId: String(shopId) }, query })),
    placeholderData: keepPreviousData,
  });
}

// only runs once a full phone number is typed
export function useCustomerLookup(shopId: number, phone: string) {
  return useQuery({
    queryKey: customerKeys.lookup(shopId, phone),
    queryFn: () =>
      call(
        api.shops[':shopId'].customers.lookup.$get({
          param: { shopId: String(shopId) },
          query: { phone },
        }),
      ),
    enabled: PHONE_REGEX.test(phone),
    retry: false,
  });
}

// one account: balance, guarantors, who they guarantee, recent promises
export function useCustomerDetail(shopId: number, shopCustomerId: number) {
  return useQuery({
    queryKey: customerKeys.detail(shopId, shopCustomerId),
    queryFn: () =>
      call(
        api.shops[':shopId'].customers[':shopCustomerId'].$get({
          param: { shopId: String(shopId), shopCustomerId: String(shopCustomerId) },
        }),
      ),
  });
}

export function useCreateCustomer(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewCustomerInput) =>
      call(
        api.shops[':shopId'].customers.$post({ param: { shopId: String(shopId) }, json: input }),
      ),
    onSuccess: () => refreshShop(qc, shopId),
  });
}

export function useUpdateAccount(shopId: number, shopCustomerId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateAccountInput) =>
      call(
        api.shops[':shopId'].customers[':shopCustomerId'].$patch({
          param: { shopId: String(shopId), shopCustomerId: String(shopCustomerId) },
          json: input,
        }),
      ),
    onSuccess: () => refreshShop(qc, shopId),
  });
}

export function useAddGuarantor(shopId: number, shopCustomerId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { guarantorCustomerId: number; guaranteeLimit: number }) =>
      call(
        api.shops[':shopId'].customers[':shopCustomerId'].guarantors.$post({
          param: { shopId: String(shopId), shopCustomerId: String(shopCustomerId) },
          json: input,
        }),
      ),
    onSuccess: () => refreshShop(qc, shopId),
  });
}
