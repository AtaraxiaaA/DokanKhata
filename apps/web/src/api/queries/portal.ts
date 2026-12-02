// react-query hooks for the customer portal (/me)
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CustomerProfileInput,
  CustomerPromiseInput,
  PaymentMethod,
  PortalPayInput,
} from '@dokankhata/shared';
import { api, call } from '@/api/client';

const ALL = ['portal'] as const;

export type ActivityKind =
  | 'sale'
  | 'payment'
  | 'adjustment'
  | 'dispute_raised'
  | 'dispute_resolved'
  | 'promise_made'
  | 'promise_resolved'
  | 'reminder';

export function usePortalHome() {
  return useQuery({ queryKey: [...ALL, 'home'], queryFn: () => call(api.portal.home.$get()) });
}

export function usePortalAccount(shopCustomerId: number) {
  return useQuery({
    queryKey: [...ALL, 'account', shopCustomerId],
    queryFn: () =>
      call(
        api.portal.accounts[':shopCustomerId'].$get({
          param: { shopCustomerId: String(shopCustomerId) },
        }),
      ),
  });
}

export function usePortalBill(saleId: number) {
  return useQuery({
    queryKey: [...ALL, 'bill', saleId],
    queryFn: () => call(api.portal.bills[':saleId'].$get({ param: { saleId: String(saleId) } })),
  });
}

export function usePortalSales(shopCustomerId: number | undefined) {
  return useQuery({
    queryKey: [...ALL, 'sales', shopCustomerId],
    queryFn: () =>
      call(
        api.portal.sales[':shopCustomerId'].$get({
          param: { shopCustomerId: String(shopCustomerId) },
        }),
      ),
    enabled: !!shopCustomerId,
  });
}

export function usePortalPayments(f: {
  shopCustomerId?: number;
  method?: PaymentMethod;
  offset?: number;
}) {
  const query = {
    shopCustomerId: f.shopCustomerId ? String(f.shopCustomerId) : undefined,
    method: f.method,
    limit: '30',
    offset: String(f.offset ?? 0),
  };
  return useQuery({
    queryKey: [...ALL, 'payments', query],
    queryFn: () => call(api.portal.payments.$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function usePortalReceipt(paymentId: number | null) {
  return useQuery({
    queryKey: [...ALL, 'receipt', paymentId],
    queryFn: () =>
      call(api.portal.payments[':paymentId'].$get({ param: { paymentId: String(paymentId) } })),
    enabled: paymentId !== null,
  });
}

export function usePortalDisputes() {
  return useQuery({
    queryKey: [...ALL, 'disputes'],
    queryFn: () => call(api.portal.disputes.$get()),
  });
}

export function useRaiseDispute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: { saleId: number; reason: string }) =>
      call(api.portal.disputes.$post({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ALL }),
  });
}

export function usePortalPromises() {
  return useQuery({
    queryKey: [...ALL, 'promises'],
    queryFn: () => call(api.portal.promises.$get()),
  });
}

export function useMakePromise() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: CustomerPromiseInput) => call(api.portal.promises.$post({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ALL }),
  });
}

export function usePortalActivity(kind?: ActivityKind, offset = 0) {
  const query = { kind, limit: '30', offset: String(offset) };
  return useQuery({
    queryKey: [...ALL, 'activity', query],
    queryFn: () => call(api.portal.activity.$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function usePortalTrust() {
  return useQuery({ queryKey: [...ALL, 'trust'], queryFn: () => call(api.portal.trust.$get()) });
}

export function usePortalSpending(months: number) {
  return useQuery({
    queryKey: [...ALL, 'spending', months],
    queryFn: () => call(api.portal.spending.$get({ query: { months: String(months) } })),
    placeholderData: keepPreviousData,
  });
}

export function usePortalGuarantees() {
  return useQuery({
    queryKey: [...ALL, 'guarantees'],
    queryFn: () => call(api.portal.guarantees.$get()),
  });
}

export function usePortalProfile() {
  return useQuery({
    queryKey: [...ALL, 'profile'],
    queryFn: () => call(api.portal.profile.$get()),
  });
}

export function useUpdatePortalProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: CustomerProfileInput) => call(api.portal.profile.$patch({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...ALL, 'profile'] }),
  });
}

// prototype wallet payment
export function usePortalPay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: PortalPayInput) => call(api.portal.pay.$post({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ALL }),
  });
}
