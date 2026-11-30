import type { useShopSettings } from '@/api/queries/settings';

export type ShopSettings = NonNullable<ReturnType<typeof useShopSettings>['data']>;
