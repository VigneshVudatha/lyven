'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Plus,
  Edit2,
  Trash2,
  Star,
  ExternalLink,
  RefreshCw,
  UploadCloud,
  ArrowLeft,
  ArrowRight,
  X,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import type { Product, ProductVariant } from '@/types';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  AdminModal,
  AdminConfirmDialog,
  AdminSearch,
  AdminFilter,
  StatusBadge,
  LoadingState,
  EmptyState,
  ErrorState,
} from '@/components/admin/AdminUI';
import { useAdminToast } from '@/components/admin/AdminToast';

interface ProductWithMeta extends Product {
  variants?: ProductVariant[];
  totalStock?: number;
}

interface ProductFormImage {
  url: string;
  altText: string;
  imageType: string;
  isPrimary: boolean;
  displayOrder: number;
}

export default function AdminProductsPage() {
  const router = useRouter();
  const { showToast } = useAdminToast();

  const [products, setProducts] = useState<ProductWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [featuredFilter, setFeaturedFilter] = useState('ALL');

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductWithMeta | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductWithMeta | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [manualImageUrl, setManualImageUrl] = useState('');

  const [formData, setFormData] = useState<{
    name: string;
    slug: string;
    description: string;
    price: string;
    category: string;
    fit: string;
    careInstructions: string;
    isPublished: boolean;
    isFeatured: boolean;
    images: ProductFormImage[];
  }>({
    name: '',
    slug: '',
    description: '',
    price: '400',
    category: 'Oversized Graphic T-Shirts',
    fit: 'Oversized Boxy Silhouette',
    careInstructions: 'Machine wash cold inside out. Do not iron directly on print.',
    isPublished: true,
    isFeatured: false,
    images: [],
  });

  const fetchProducts = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/admin/products');
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load products');
      setProducts(data.data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error loading products');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      slug: '',
      description: '',
      price: '400',
      category: 'Oversized Graphic T-Shirts',
      fit: 'Oversized Boxy Silhouette',
      careInstructions: 'Machine wash cold inside out. Do not iron directly on print.',
      isPublished: true,
      isFeatured: false,
      images: [],
    });
    setManualImageUrl('');
    setModalOpen(true);
  };

  const openEditModal = (product: ProductWithMeta) => {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      slug: product.slug,
      description: product.description,
      price: String(Math.round(product.pricePaise / 100)),
      category: product.category,
      fit: product.fit,
      careInstructions: product.careInstructions || '',
      isPublished: product.active,
      isFeatured: Boolean(product.featured),
      images: product.images.map((img, idx) => ({
        url: img.url,
        altText: img.alt,
        imageType: img.type,
        isPrimary: Boolean(img.isPrimary),
        displayOrder: img.order ?? idx,
      })),
    });
    setManualImageUrl('');
    setModalOpen(true);
  };

  const handleTogglePublish = async (product: ProductWithMeta) => {
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: product.id, isPublished: !product.active }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(`"${product.name}" is now ${!product.active ? 'Published' : 'Unpublished'}.`, 'success');
      fetchProducts();
    } else {
      showToast(data.error || 'Failed to update status', 'error');
    }
  };

  const handleToggleFeatured = async (product: ProductWithMeta) => {
    const next = !product.featured;
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: product.id, isFeatured: next }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(`"${product.name}" ${next ? 'marked as Featured' : 'removed from Featured'}.`, 'success');
      fetchProducts();
    } else {
      showToast(data.error || 'Failed to update featured flag', 'error');
    }
  };

  const handleMultipleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const MAX_FILES = 10;
    const MAX_BATCH_BYTES = 4 * 1024 * 1024;
    if (fileList.length > MAX_FILES) {
      showToast(`Maximum ${MAX_FILES} images allowed per upload batch.`, 'error');
      e.target.value = '';
      return;
    }

    let totalBytes = 0;
    for (let i = 0; i < fileList.length; i++) totalBytes += fileList[i].size;
    if (totalBytes > MAX_BATCH_BYTES) {
      showToast('Total image size exceeds the 4 MB per-batch upload limit. Please upload fewer or smaller images.', 'error');
      e.target.value = '';
      return;
    }

    setUploadingImage(true);
    try {
      const fd = new FormData();
      for (let i = 0; i < fileList.length; i++) fd.append('files', fileList[i]);
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Image upload failed', 'error');
        return;
      }
      const uploaded: Array<{ url: string; name: string }> = data.data?.uploaded || [];
      setFormData((prev) => {
        const hasPrimary = prev.images.some((img) => img.isPrimary);
        const added: ProductFormImage[] = uploaded.map((u, idx) => ({
          url: u.url,
          altText: prev.name || u.name,
          imageType: 'gallery',
          isPrimary: !hasPrimary && idx === 0,
          displayOrder: prev.images.length + idx,
        }));
        return { ...prev, images: [...prev.images, ...added] };
      });
      showToast(`${uploaded.length} image(s) uploaded.`, 'success');
    } catch {
      showToast('Network error uploading images', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddManualUrl = () => {
    const trimmed = manualImageUrl.trim();
    if (!trimmed) return;
    setFormData((prev) => ({
      ...prev,
      images: [
        ...prev.images,
        {
          url: trimmed,
          altText: prev.name || 'LYVEN Product',
          imageType: 'gallery',
          isPrimary: prev.images.length === 0,
          displayOrder: prev.images.length,
        },
      ],
    }));
    setManualImageUrl('');
  };

  const setPrimaryImage = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      images: prev.images.map((img, i) => ({ ...img, isPrimary: i === idx })),
    }));
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= formData.images.length) return;
    setFormData((prev) => {
      const next = [...prev.images];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        images: next.map((img, i) => ({ ...img, displayOrder: i })),
      };
    });
  };

  const removeImage = (idx: number) => {
    setFormData((prev) => {
      const next = prev.images.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((i) => i.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return {
        ...prev,
        images: next.map((img, i) => ({ ...img, displayOrder: i })),
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const method = editingProduct ? 'PATCH' : 'POST';
      const payload = editingProduct
        ? { id: editingProduct.id, ...formData }
        : formData;
      const res = await fetch('/api/admin/products', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to save product', 'error');
        return;
      }
      showToast(data.message || 'Product saved.', 'success');
      setModalOpen(false);
      fetchProducts();
    } catch {
      showToast('Network error saving product', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/products?id=${encodeURIComponent(deleteTarget.id)}&permanent=true`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Product updated.', 'success');
        setDeleteTarget(null);
        fetchProducts();
      } else {
        showToast(data.error || 'Failed to remove product', 'error');
      }
    } finally {
      setDeleting(false);
    }
  };

  const filtered = products.filter((p) => {
    if (statusFilter === 'ACTIVE' && !p.active) return false;
    if (statusFilter === 'INACTIVE' && p.active) return false;
    if (featuredFilter === 'FEATURED' && !p.featured) return false;
    if (featuredFilter === 'STANDARD' && p.featured) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (
        !p.name.toLowerCase().includes(q) &&
        !p.slug.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  if (loading) return <LoadingState label="Loading product catalogue..." />;
  if (error && products.length === 0) return <ErrorState message={error} onRetry={fetchProducts} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Catalogue"
        title="Products"
        description="Manage product details, featured status, multi-image galleries, and storefront visibility."
        actions={
          <>
            <button
              type="button"
              onClick={fetchProducts}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B0B0D] text-[#FAF8F3] rounded-xl text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5 text-[#C9A45C]" />
              Add Product
            </button>
          </>
        }
      />

      <AdminCard className="flex flex-wrap items-end gap-3">
        <AdminSearch
          value={search}
          onChange={setSearch}
          placeholder="Search product name, slug, category..."
          label="Search products"
        />
        <AdminFilter
          label="Visibility"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'ALL', label: 'All Products' },
            { value: 'ACTIVE', label: 'Published' },
            { value: 'INACTIVE', label: 'Unpublished' },
          ]}
        />
        <AdminFilter
          label="Featured"
          value={featuredFilter}
          onChange={setFeaturedFilter}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'FEATURED', label: 'Featured Only' },
            { value: 'STANDARD', label: 'Non-Featured' },
          ]}
        />
      </AdminCard>

      {filtered.length === 0 ? (
        <EmptyState title="No products found" description="Adjust filters or add a new product." />
      ) : (
        <AdminTable>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F3] text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Featured</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAF8F3]/60">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      {p.images[0]?.url ? (
                        <img
                          src={p.images[0].url}
                          alt={p.name}
                          className="w-11 h-11 rounded-lg object-cover border border-neutral-200 bg-[#FAF8F3]"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg border border-neutral-200 bg-[#FAF8F3]" />
                      )}
                      <div>
                        <div className="font-semibold text-[#0B0B0D]">{p.name}</div>
                        <div className="text-[11px] font-mono text-neutral-500">/{p.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold">{formatINR(p.pricePaise)}</td>
                  <td className="py-3.5 px-4">
                    <button type="button" onClick={() => handleTogglePublish(p)}>
                      <StatusBadge status={p.active ? 'ACTIVE' : 'INACTIVE'} label={p.active ? 'Published' : 'Hidden'} />
                    </button>
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(p)}
                      aria-label={`Toggle featured for ${p.name}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] border ${p.featured
                        ? 'bg-[#FAF8F3] border-[#C9A45C] text-[#8E6F32]'
                        : 'bg-white border-neutral-200 text-neutral-500'
                        }`}
                    >
                      <Star className={`w-3 h-3 ${p.featured ? 'fill-[#C9A45C] text-[#C9A45C]' : ''}`} />
                      {p.featured ? 'Featured' : 'Standard'}
                    </button>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link
                        href={`/products/${p.slug}`}
                        target="_blank"
                        aria-label={`Preview ${p.name}`}
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:text-[#0B0B0D]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        aria-label={`Edit ${p.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] text-[11px]"
                      >
                        <Edit2 className="w-3 h-3 text-[#C9A45C]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        aria-label={`Delete or archive ${p.name}`}
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-500 hover:text-red-700 hover:border-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}

      {/* Create/Edit Modal */}
      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProduct ? `Edit ${editingProduct.name}` : 'Add Product'}
        maxWidth="max-w-3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="product-form"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#0B0B0D] text-[#FAF8F3] text-xs font-medium disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Product Name
              </label>
              <input
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Slug
              </label>
              <input
                value={formData.slug}
                onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                placeholder="auto-generated-if-blank"
                className="w-full border border-neutral-200 rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Price (INR)
              </label>
              <input
                type="number"
                required
                min={1}
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Category
              </label>
              <input
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Fit / Silhouette
              </label>
              <input
                value={formData.fit}
                onChange={(e) => setFormData({ ...formData, fit: e.target.value })}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="flex items-center gap-6 pt-5">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.isPublished}
                  onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
                />
                Published
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.isFeatured}
                  onChange={(e) => setFormData({ ...formData, isFeatured: e.target.checked })}
                />
                Featured
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Description
            </label>
            <textarea
              required
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Care Instructions
            </label>
            <input
              value={formData.careInstructions}
              onChange={(e) => setFormData({ ...formData, careInstructions: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          {/* Image Gallery Management */}
          <div className="border border-neutral-200 rounded-xl p-4 bg-[#FAF8F3] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0B0B0D]">Product Images</span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] cursor-pointer">
                <UploadCloud className="w-3.5 h-3.5 text-[#C9A45C]" />
                {uploadingImage ? 'Uploading...' : 'Upload Images'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  multiple
                  disabled={uploadingImage}
                  onChange={handleMultipleImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={manualImageUrl}
                onChange={(e) => setManualImageUrl(e.target.value)}
                placeholder="Or paste image URL..."
                className="flex-1 bg-white border border-neutral-200 rounded-lg px-3 py-1.5"
              />
              <button
                type="button"
                onClick={handleAddManualUrl}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white font-medium"
              >
                Add URL
              </button>
            </div>

            {formData.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {formData.images.map((img, idx) => (
                  <div key={`${img.url}-${idx}`} className="bg-white border border-neutral-200 rounded-lg p-2 space-y-1.5">
                    <img src={img.url} alt={img.altText} className="w-full h-24 object-cover rounded" />
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setPrimaryImage(idx)}
                        className={`text-[10px] px-1.5 py-0.5 rounded ${img.isPrimary ? 'bg-[#0B0B0D] text-[#C9A45C]' : 'bg-neutral-100 text-neutral-600'
                          }`}
                      >
                        {img.isPrimary ? 'Primary' : 'Set Primary'}
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => moveImage(idx, -1)} aria-label="Move left" className="p-0.5">
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => moveImage(idx, 1)} aria-label="Move right" className="p-0.5">
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => removeImage(idx)} aria-label="Remove image" className="p-0.5 text-red-600">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </AdminModal>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Remove or Archive Product"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.name}"? If historical orders reference this product, LYVEN will safely archive it instead of deleting.`
            : ''
        }
        confirmLabel="Confirm"
        destructive
        loading={deleting}
      />
    </div>
  );
}
