// UPDATED: apps/web/src/api/queries/products.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export const productKeys = {
  all: (shopId: number) => ['products', shopId] as const,
  allFull: (shopId: number) => ['products', shopId, 'all'] as const,
  catalog: (shopId: number) => ['products', shopId, 'catalog'] as const,
  categories: () => ['meta', 'categories'] as const,
};

export function useShopProducts(shopId: number) {
  return useQuery({
    queryKey: productKeys.all(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].products.$get({ param: { shopId: String(shopId) }, query: {} })),
  });
}

export function useShopProductsFull(shopId: number) {
  return useQuery({
    queryKey: productKeys.allFull(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].products.all.$get({ param: { shopId: String(shopId) } })),
  });
}

export function useCatalogProducts(shopId: number, q?: string, categoryId?: number) {
  return useQuery({
    queryKey: [...productKeys.catalog(shopId), q, categoryId],
    queryFn: () =>
      call(
        api.shops[':shopId'].products.catalog.$get({
          param: { shopId: String(shopId) },
          query: {
            ...(q ? { q } : {}),
            ...(categoryId ? { categoryId: String(categoryId) } : {}),
          },
        }),
      ),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: productKeys.categories(),
    queryFn: () => call(api.meta.categories.$get()),
    staleTime: Infinity,
  });
}

export function useAddShopProduct(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      productId: number;
      sellPrice: number;
      stockQty: number;
      reorderLevel: number;
      trackStock: boolean;
    }) =>
      call(
        api.shops[':shopId'].products.$post({
          param: { shopId: String(shopId) },
          json: body,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: productKeys.allFull(shopId) });
      qc.invalidateQueries({ queryKey: productKeys.all(shopId) });
      qc.invalidateQueries({ queryKey: productKeys.catalog(shopId) });
    },
  });
}

export function useUpdateShopProduct(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      shopProductId,
      ...body
    }: {
      shopProductId: number;
      sellPrice?: number;
      stockQty?: number;
      reorderLevel?: number;
      trackStock?: boolean;
      isActive?: boolean;
    }) =>
      call(
        api.shops[':shopId'].products[':shopProductId'].$patch({
          param: { shopId: String(shopId), shopProductId: String(shopProductId) },
          json: body,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: productKeys.allFull(shopId) });
      qc.invalidateQueries({ queryKey: productKeys.all(shopId) });
    },
  });
}
