// Product catalog page — browse the shared catalog and add items to this shop's price list.
import { useState } from 'react';
import { PackageSearch, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage } from '@/api/client';
import {
  useAddShopProduct,
  useCatalogProducts,
  useCategories,
} from '@/api/queries/products';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

type CatalogProduct = {
  productId: number;
  name: string;
  banglaName: string | null;
  brand: string;
  unit: string;
  categoryId: number;
  category: string;
};

type AddForm = {
  sellPrice: string;
  stockQty: string;
  reorderLevel: string;
  trackStock: boolean;
};

const defaultForm = (): AddForm => ({
  sellPrice: '',
  stockQty: '0',
  reorderLevel: '0',
  trackStock: true,
});

export default function ProductsPage() {
  const shop = useShop();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [form, setForm] = useState<AddForm>(defaultForm());

  const categories = useCategories();
  const catalog = useCatalogProducts(shop.shopId, search || undefined, categoryId);
  const addProduct = useAddShopProduct(shop.shopId);

  const open = (p: CatalogProduct) => {
    setSelected(p);
    setForm(defaultForm());
  };
  const close = () => setSelected(null);

  const submit = async () => {
    if (!selected) return;
    const sellPrice = parseFloat(form.sellPrice);
    if (!sellPrice || sellPrice <= 0) {
      toast.error('Enter a valid sell price');
      return;
    }
    try {
      await addProduct.mutateAsync({
        productId: selected.productId,
        sellPrice,
        stockQty: parseFloat(form.stockQty) || 0,
        reorderLevel: parseFloat(form.reorderLevel) || 0,
        trackStock: form.trackStock,
      });
      toast.success(`${selected.name} added to your price list`);
      close();
    } catch (e) {
      toast.error('Could not add product', { description: errorMessage(e) });
    }
  };

  return (
    <div>
      <PageHeader
        title="Product catalog"
        description="Browse the shared catalog and add products to this shop's price list."
      />

      {/* Filters */}
      <div className="mb-5 flex flex-wrap gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rice, তেল, Lux…"
            className="h-9 pl-9"
          />
        </div>

        <ScrollArea className="max-w-full">
          <div className="flex gap-2 pb-1">
            <button
              onClick={() => setCategoryId(undefined)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                !categoryId
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background hover:bg-accent'
              }`}
            >
              All
            </button>
            {(categories.data ?? []).map((cat) => (
              <button
                key={cat.categoryId}
                onClick={() =>
                  setCategoryId(cat.categoryId === categoryId ? undefined : cat.categoryId)
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryId === cat.categoryId
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background hover:bg-accent'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Grid */}
      {catalog.isPending ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : catalog.isError ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : !catalog.data?.length ? (
        <EmptyState
          icon={PackageSearch}
          title="Nothing found"
          description="All catalog products may already be in your price list, or try a different search."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.data.map((p) => (
            <Card
              key={p.productId}
              className="cursor-pointer transition-shadow hover:shadow-md"
              onClick={() => open(p)}
            >
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-sm font-semibold">
                      {p.name}
                      {p.brand !== 'Loose' && (
                        <span className="ml-1 font-normal text-muted-foreground">· {p.brand}</span>
                      )}
                    </CardTitle>
                    {p.banglaName && (
                      <p className="font-bangla mt-0.5 text-xs text-muted-foreground">
                        {p.banglaName}
                      </p>
                    )}
                  </div>
                  <Badge variant="secondary" className="shrink-0 text-xs">
                    {p.unit}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-0">
                <span className="text-xs text-muted-foreground">{p.category}</span>
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs">
                  <Plus className="size-3" />
                  Add
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add product dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add to price list</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted px-4 py-3 text-sm">
                <p className="font-medium">{selected.name}</p>
                <p className="text-xs text-muted-foreground">
                  {selected.brand !== 'Loose' && `${selected.brand} · `}
                  {selected.category} · per {selected.unit}
                </p>
              </div>

              <div className="space-y-1">
                <Label htmlFor="sell-price">
                  Sell price (৳ per {selected.unit}){' '}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="sell-price"
                  type="number"
                  min={0}
                  step="0.5"
                  placeholder="e.g. 120"
                  value={form.sellPrice}
                  onChange={(e) => setForm((f) => ({ ...f, sellPrice: e.target.value }))}
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="stock-qty">Opening stock ({selected.unit})</Label>
                  <Input
                    id="stock-qty"
                    type="number"
                    min={0}
                    value={form.stockQty}
                    onChange={(e) => setForm((f) => ({ ...f, stockQty: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reorder-level">Reorder level</Label>
                  <Input
                    id="reorder-level"
                    type="number"
                    min={0}
                    value={form.reorderLevel}
                    onChange={(e) => setForm((f) => ({ ...f, reorderLevel: e.target.value }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <div>
                  <p className="text-sm font-medium">Track stock</p>
                  <p className="text-xs text-muted-foreground">
                    Block sales when out of stock
                  </p>
                </div>
                <Switch
                  checked={form.trackStock}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, trackStock: v }))}
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button variant="outline" className="flex-1" onClick={close}>
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  onClick={submit}
                  disabled={addProduct.isPending}
                >
                  {addProduct.isPending ? 'Adding…' : 'Add to shop'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
