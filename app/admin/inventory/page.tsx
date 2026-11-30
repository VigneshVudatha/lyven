'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RefreshCw, Save } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import type { Product, ProductVariant } from '@/types';
import {
  AdminPageHeader,
  AdminTable,
  LoadingState,
} from '@/components/admin/AdminUI';
import { useAdminToast } from '@/components/admin/AdminToast';

interface InventoryItem {
  product: Product;
  variants: ProductVariant[];
  totalStock: number;
  lowStockVariants: ProductVariant[];
}

export default function AdminInventoryPage() {
  const router = useRouter();
  const { showToast } = useAdminToast();
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [updating, setUpdating] = useState<string | null>(null);
  const [stockInputs, setStockInputs] = useState<Record<string, number>>({});

  const fetchInventory = async () => {
    try {
      const res = await fetch('/api/admin/inventory');
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (data.success) {
        setInventory(data.data);
        const inputs: Record<string, number> = {};
        data.data.forEach((item: InventoryItem) => {
          item.variants.forEach((v) => {
            inputs[v.id] = v.quantity;
          });
        });
        setStockInputs(inputs);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, []);

  const handleStockChange = (variantId: string, val: string) => {
    const num = parseInt(val, 10);
    setStockInputs((prev) => ({
      ...prev,
      [variantId]: isNaN(num) ? 0 : num,
    }));
  };

  const handleSaveVariant = async (variantId: string) => {
    const qty = stockInputs[variantId];
    setUpdating(variantId);

    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId, quantity: qty }),
      });

      const data = await res.json();
      if (data.success) {
        showToast(`Stock updated to ${qty} units.`, 'success');
        await fetchInventory();
      } else {
        showToast(data.error || 'Failed to update stock', 'error');
      }
    } catch {
      showToast('Network error updating stock', 'error');
    } finally {
      setUpdating(null);
    }
  };

  if (loading) return <LoadingState label="Loading inventory matrix..." />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Existing Warehouse Integration"
        title="Inventory Matrix"
        description="Live variant stock levels linked to checkout deduction and order restoration."
        actions={
          <button
            type="button"
            onClick={fetchInventory}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        }
      />

      <div className="space-y-6">
        {inventory.map((item) => (
          <AdminTable key={item.product.id}>
            <div className="px-6 py-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF8F3]">
              <div>
                <h2 className="text-base font-serif font-semibold text-[#0B0B0D]">{item.product.name}</h2>
                <p className="text-xs text-neutral-500 mt-0.5 font-mono">
                  {formatINR(item.product.pricePaise)} &bull; {item.product.fit}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-neutral-500">Total Units</p>
                <p className="text-lg font-mono font-semibold text-[#0B0B0D]">{item.totalStock}</p>
              </div>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
                <tr>
                  <th className="py-3 px-6">SKU</th>
                  <th className="py-3 px-6">Size</th>
                  <th className="py-3 px-6">Color</th>
                  <th className="py-3 px-6">Quantity</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-mono">
                {item.variants.map((v) => {
                  const isLow = v.quantity <= 5 && v.quantity > 0;
                  const isOut = v.quantity === 0;
                  return (
                    <tr key={v.id} className="hover:bg-[#FAF8F3]/60">
                      <td className="py-3.5 px-6 font-medium text-[#0B0B0D]">{v.sku}</td>
                      <td className="py-3.5 px-6 font-semibold">{v.size}</td>
                      <td className="py-3.5 px-6 text-neutral-600 font-sans">{v.color}</td>
                      <td className="py-3.5 px-6">
                        <input
                          type="number"
                          min="0"
                          value={stockInputs[v.id] ?? v.quantity}
                          onChange={(e) => handleStockChange(v.id, e.target.value)}
                          className="w-24 bg-white border border-neutral-200 rounded-lg px-3 py-1.5 text-xs text-center"
                        />
                      </td>
                      <td className="py-3.5 px-6">
                        {isOut ? (
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Low ({v.quantity})
                          </span>
                        ) : (
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                            In Stock ({v.quantity})
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveVariant(v.id)}
                          disabled={updating === v.id || stockInputs[v.id] === v.quantity}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0B0D] text-[#FAF8F3] text-[11px] rounded-lg disabled:opacity-30"
                        >
                          <Save className="w-3 h-3 text-[#C9A45C]" />
                          {updating === v.id ? 'Saving...' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </AdminTable>
        ))}
      </div>
    </div>
  );
}
