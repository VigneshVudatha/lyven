import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin';
import { SEED_PRODUCTS, SEED_VARIANTS } from '@/lib/products/data';
import type {
  Product,
  ProductVariant,
  Order,
  PaymentRecord,
  CustomDesignEnquiry,
  FulfilmentStatus,
  PaymentStatus,
} from '@/types';

// ====================================================================
// In-Memory Fallback Cache (for offline dev & build-time pre-rendering)
// ====================================================================
const inMemoryOrders = new Map<string, Order & { idempotencyKey?: string }>();
const inMemoryPayments = new Map<string, PaymentRecord>();
const inMemoryProcessedKeys = new Set<string>();
const inMemoryEnquiries = new Map<string, CustomDesignEnquiry>();
const memoryProducts = new Map<string, Product>(SEED_PRODUCTS.map((p) => [p.id, { ...p }]));
const memoryVariants = new Map<string, ProductVariant>(SEED_VARIANTS.map((v) => [v.id, { ...v }]));

let demoSeeded = false;
export function ensureDemoOrdersSeeded() {
  if (demoSeeded || inMemoryOrders.size > 0) return;
  demoSeeded = true;

  const demo1: Order & { idempotencyKey?: string } = {
    id: 'ord_demo_01',
    orderRef: 'LYV-20261012-VK891',
    customer: {
      fullName: 'Aarav Sharma',
      mobile: '9876543210',
      email: 'aarav@example.com',
      houseFlat: 'Flat 402, Prestige Tower',
      streetLocality: 'Indiranagar 12th Main',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560038',
    },
    items: [
      {
        productId: 'prod_virat_kohli',
        variantId: 'var_vk_l',
        sku: 'LYV-VK-L',
        name: 'LYVEN Virat Kohli Graphic Oversized T-Shirt',
        slug: 'virat-kohli',
        size: 'L',
        color: 'Jet Black',
        quantity: 1,
        unitPricePaise: 40000,
        totalPricePaise: 40000,
        image: '/images/products/virat-kohli-tee-front.jpg',
      },
    ],
    subtotalPaise: 40000,
    deliveryChargePaise: 0,
    taxPaise: 0,
    totalPaise: 40000,
    paymentMethod: 'ONLINE',
    paymentStatus: 'PAID',
    fulfilmentStatus: 'PROCESSING',
    razorpayOrderId: 'order_rzp_demo_101',
    razorpayPaymentId: 'pay_rzp_demo_901',
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    idempotencyKey: 'idemp_demo_01',
  };

  const demo2: Order & { idempotencyKey?: string } = {
    id: 'ord_demo_02',
    orderRef: 'LYV-20261012-MV412',
    customer: {
      fullName: 'Priya Iyer',
      mobile: '9845123456',
      email: 'priya.iyer@example.com',
      houseFlat: 'Villa 14, Palm Meadows',
      streetLocality: 'Whitefield',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560066',
    },
    items: [
      {
        productId: 'prod_dude',
        variantId: 'var_dude_m',
        sku: 'LYV-DUDE-BLK-M',
        name: 'LYVEN DUDE Graphic Oversized T-Shirt',
        slug: 'dude',
        size: 'M',
        color: 'Jet Black',
        quantity: 2,
        unitPricePaise: 40000,
        totalPricePaise: 80000,
        image: '/images/products/dude-tee-front.jpg',
      },
    ],
    subtotalPaise: 80000,
    deliveryChargePaise: 0,
    taxPaise: 0,
    totalPaise: 80000,
    paymentMethod: 'COD',
    paymentStatus: 'PENDING',
    fulfilmentStatus: 'SHIPPED',
    courierName: 'BlueDart Express',
    trackingId: 'BD89021948IN',
    trackingUrl: 'https://www.bluedart.com',
    createdAt: new Date(Date.now() - 3600000 * 18).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 8).toISOString(),
    idempotencyKey: 'idemp_demo_02',
  };

  inMemoryOrders.set(demo1.id, demo1);
  inMemoryOrders.set(demo2.id, demo2);
  inMemoryProcessedKeys.add('idemp_demo_01');
  inMemoryProcessedKeys.add('idemp_demo_02');
}

// Helper to convert database product row to Product domain interface
function mapRowToProduct(p: any, images: any[] = []): Product {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    pricePaise: p.price_paise,
    fit: p.fit || 'Oversized Boxy Silhouette',
    category: p.category || 'Oversized Graphic T-Shirts',
    careInstructions: p.care_instructions || undefined,
    active: Boolean(p.is_published),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    images: images
      .sort((a, b) => {
        // Primary image is prioritized at index 0
        if (a.is_primary && !b.is_primary) return -1;
        if (!a.is_primary && b.is_primary) return 1;
        return (a.display_order ?? 0) - (b.display_order ?? 0);
      })
      .map((img) => ({
        id: img.id,
        url: img.url,
        alt: img.alt_text || p.name,
        type: img.image_type || 'front',
        order: img.display_order ?? 0,
        isPrimary: Boolean(img.is_primary),
      })),
  };
}

// ====================================================================
// 1. PRODUCT OPERATIONS
// ====================================================================

export async function getAllProducts(): Promise<Product[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data: productsData, error: prodErr } = await supabase
        .from('products')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (!prodErr && productsData && productsData.length > 0) {
        const productIds = productsData.map((p) => p.id);
        const { data: imagesData } = await supabase
          .from('product_images')
          .select('*')
          .in('product_id', productIds);

        return productsData.map((p) => {
          const imgs = (imagesData || []).filter((img) => img.product_id === p.id);
          return mapRowToProduct(p, imgs);
        });
      }
    } catch (err) {
      console.warn('[Supabase] getAllProducts error, using fallback:', err);
    }
  }

  return Array.from(memoryProducts.values()).filter((p) => p.active);
}

export async function getAllProductsAdmin(): Promise<Product[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data: productsData, error: prodErr } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });

      if (!prodErr && productsData && productsData.length > 0) {
        const productIds = productsData.map((p) => p.id);
        const { data: imagesData } = await supabase
          .from('product_images')
          .select('*')
          .in('product_id', productIds);

        return productsData.map((p) => {
          const imgs = (imagesData || []).filter((img) => img.product_id === p.id);
          return mapRowToProduct(p, imgs);
        });
      }
    } catch (err) {
      console.warn('[Supabase] getAllProductsAdmin error, using fallback:', err);
    }
  }

  return Array.from(memoryProducts.values());
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data: p, error } = await supabase
        .from('products')
        .select('*')
        .eq('slug', slug)
        .eq('is_published', true)
        .maybeSingle();

      if (!error && p) {
        const { data: imagesData } = await supabase
          .from('product_images')
          .select('*')
          .eq('product_id', p.id);

        return mapRowToProduct(p, imagesData || []);
      }
    } catch (err) {
      console.warn('[Supabase] getProductBySlug error, using fallback:', err);
    }
  }

  return Array.from(memoryProducts.values()).find((p) => p.slug === slug && p.active);
}

export async function getProductById(id: string): Promise<Product | undefined> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data: p, error } = await supabase
        .from('products')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (!error && p) {
        const { data: imagesData } = await supabase
          .from('product_images')
          .select('*')
          .eq('product_id', p.id);

        return mapRowToProduct(p, imagesData || []);
      }
    } catch (err) {
      console.warn('[Supabase] getProductById error, using fallback:', err);
    }
  }

  return memoryProducts.get(id);
}

export async function createProduct(productData: {
  slug: string;
  name: string;
  description: string;
  pricePaise: number;
  compareAtPricePaise?: number;
  fit?: string;
  category?: string;
  fabric?: string;
  careInstructions?: string;
  isPublished?: boolean;
  images?: { url: string; altText?: string; imageType?: string; displayOrder?: number; isPrimary?: boolean }[];
  variants?: { size: string; color?: string; sku: string; quantity: number }[];
}): Promise<Product> {
  const newId = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    // 1. Insert product
    const { data: insertedProd, error: prodErr } = await supabase
      .from('products')
      .insert({
        id: newId,
        slug: productData.slug,
        name: productData.name,
        description: productData.description,
        price_paise: productData.pricePaise,
        compare_at_price_paise: productData.compareAtPricePaise || null,
        fit: productData.fit || 'Oversized Boxy Silhouette',
        category: productData.category || 'Oversized Graphic T-Shirts',
        fabric: productData.fabric || '240 GSM French Terry Combed Cotton',
        care_instructions: productData.careInstructions || null,
        is_published: productData.isPublished !== undefined ? productData.isPublished : true,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();

    if (prodErr) {
      throw new Error(`Failed to create product in database: ${prodErr.message}`);
    }

    // 2. Insert Images (supporting primary image flag)
    if (productData.images && productData.images.length > 0) {
      const hasExplicitPrimary = productData.images.some((img) => img.isPrimary);
      const imageRows = productData.images.map((img, idx) => ({
        id: `img_${Date.now()}_${idx}`,
        product_id: newId,
        url: img.url,
        alt_text: img.altText || productData.name,
        image_type: img.imageType || 'front',
        display_order: img.displayOrder !== undefined ? img.displayOrder : idx,
        is_primary: hasExplicitPrimary ? Boolean(img.isPrimary) : idx === 0,
      }));
      await supabase.from('product_images').insert(imageRows);
    }

    // 3. Insert Variants
    if (productData.variants && productData.variants.length > 0) {
      const variantRows = productData.variants.map((v) => ({
        id: `var_${Date.now()}_${v.size.toLowerCase()}`,
        product_id: newId,
        size: v.size,
        color: v.color || 'Jet Black',
        sku: v.sku,
        quantity: v.quantity,
        is_active: true,
      }));
      await supabase.from('product_variants').insert(variantRows);
    }

    return (await getProductById(newId))!;
  }

  // Memory fallback
  const fallbackProduct: Product = {
    id: newId,
    slug: productData.slug,
    name: productData.name,
    description: productData.description,
    pricePaise: productData.pricePaise,
    fit: productData.fit || 'Oversized Boxy Silhouette',
    category: productData.category || 'Oversized Graphic T-Shirts',
    active: productData.isPublished !== undefined ? productData.isPublished : true,
    careInstructions: productData.careInstructions,
    createdAt: now,
    updatedAt: now,
    images: (productData.images || []).map((img, i) => ({
      url: img.url,
      alt: img.altText || productData.name,
      type: (img.imageType as any) || 'front',
      order: i,
    })),
  };
  memoryProducts.set(newId, fallbackProduct);

  (productData.variants || []).forEach((v) => {
    const varId = `var_${newId}_${v.size.toLowerCase()}`;
    memoryVariants.set(varId, {
      id: varId,
      productId: newId,
      size: v.size as any,
      color: v.color || 'Jet Black',
      sku: v.sku,
      quantity: v.quantity,
      active: true,
    });
  });

  return fallbackProduct;
}

export async function updateProduct(
  id: string,
  updates: {
    slug?: string;
    name?: string;
    description?: string;
    pricePaise?: number;
    fit?: string;
    category?: string;
    careInstructions?: string;
    isPublished?: boolean;
    images?: { url: string; altText?: string; imageType?: string; displayOrder?: number; isPrimary?: boolean }[];
  }
): Promise<Product | null> {
  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const updatePayload: any = { updated_at: now };
    if (updates.slug) updatePayload.slug = updates.slug;
    if (updates.name) updatePayload.name = updates.name;
    if (updates.description) updatePayload.description = updates.description;
    if (updates.pricePaise !== undefined) updatePayload.price_paise = updates.pricePaise;
    if (updates.fit) updatePayload.fit = updates.fit;
    if (updates.category) updatePayload.category = updates.category;
    if (updates.careInstructions !== undefined) updatePayload.care_instructions = updates.careInstructions;
    if (updates.isPublished !== undefined) updatePayload.is_published = updates.isPublished;

    const { error: updErr } = await supabase.from('products').update(updatePayload).eq('id', id);
    if (updErr) {
      throw new Error(`Failed to update product: ${updErr.message}`);
    }

    if (updates.images !== undefined) {
      await supabase.from('product_images').delete().eq('product_id', id);
      if (updates.images.length > 0) {
        const hasExplicitPrimary = updates.images.some((img) => img.isPrimary);
        const imageRows = updates.images.map((img, idx) => ({
          id: `img_${Date.now()}_${idx}`,
          product_id: id,
          url: img.url,
          alt_text: img.altText || updates.name || 'LYVEN Apparel',
          image_type: img.imageType || 'front',
          display_order: img.displayOrder !== undefined ? img.displayOrder : idx,
          is_primary: hasExplicitPrimary ? Boolean(img.isPrimary) : idx === 0,
        }));
        await supabase.from('product_images').insert(imageRows);
      }
    }

    return (await getProductById(id)) || null;
  }

  // Memory fallback
  const existing = memoryProducts.get(id);
  if (!existing) return null;
  const updated: Product = {
    ...existing,
    slug: updates.slug || existing.slug,
    name: updates.name || existing.name,
    description: updates.description || existing.description,
    pricePaise: updates.pricePaise !== undefined ? updates.pricePaise : existing.pricePaise,
    fit: updates.fit || existing.fit,
    category: updates.category || existing.category,
    careInstructions: updates.careInstructions !== undefined ? updates.careInstructions : existing.careInstructions,
    active: updates.isPublished !== undefined ? updates.isPublished : existing.active,
    updatedAt: now,
    images: updates.images
      ? updates.images.map((img, i) => ({
          url: img.url,
          alt: img.altText || existing.name,
          type: (img.imageType as any) || 'front',
          order: img.displayOrder !== undefined ? img.displayOrder : i,
          isPrimary: img.isPrimary !== undefined ? img.isPrimary : i === 0,
        }))
      : existing.images,
  };
  memoryProducts.set(id, updated);
  return updated;
}

export async function archiveProduct(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('products').update({ is_published: false }).eq('id', id);
    return !error;
  }
  const prod = memoryProducts.get(id);
  if (prod) {
    prod.active = false;
    return true;
  }
  return false;
}

export async function deleteProductPermanently(id: string): Promise<{
  success: boolean;
  deleted: boolean;
  archived: boolean;
  message: string;
}> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();

    // Safety check: Does this product have existing order items?
    const { count, error: countErr } = await supabase
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', id);

    if (!countErr && count && count > 0) {
      // Historical orders exist! Protect sales history by archiving instead
      await archiveProduct(id);
      return {
        success: true,
        deleted: false,
        archived: true,
        message: `Product is linked to ${count} historical customer order(s). It has been safely archived to protect order records.`,
      };
    }

    // Zero customer orders exist - safe to permanently delete test product
    await supabase.from('product_images').delete().eq('product_id', id);
    await supabase.from('inventory_movements').delete().eq('product_id', id);
    await supabase.from('product_variants').delete().eq('product_id', id);
    const { error: delErr } = await supabase.from('products').delete().eq('id', id);

    if (delErr) {
      throw new Error(`Failed to delete product: ${delErr.message}`);
    }

    return {
      success: true,
      deleted: true,
      archived: false,
      message: 'Test product and associated inventory permanently deleted.',
    };
  }

  // Memory fallback
  const prod = memoryProducts.get(id);
  if (prod) {
    memoryProducts.delete(id);
    return {
      success: true,
      deleted: true,
      archived: false,
      message: 'Product deleted from memory store.',
    };
  }

  return {
    success: false,
    deleted: false,
    archived: false,
    message: 'Product not found.',
  };
}

// ====================================================================
// 2. VARIANT & INVENTORY OPERATIONS
// ====================================================================

export async function getVariantsForProduct(productId: string): Promise<ProductVariant[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', productId)
        .eq('is_active', true);

      if (!error && data && data.length > 0) {
        return data.map((v) => ({
          id: v.id,
          productId: v.product_id,
          size: v.size,
          color: v.color,
          sku: v.sku,
          quantity: v.quantity,
          active: v.is_active,
        }));
      }
    } catch (err) {
      console.warn('[Supabase] getVariantsForProduct fallback:', err);
    }
  }

  return Array.from(memoryVariants.values()).filter(
    (v) => v.productId === productId && v.active
  );
}

export async function getVariantById(variantId: string): Promise<ProductVariant | undefined> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('product_variants')
        .select('*')
        .eq('id', variantId)
        .maybeSingle();

      if (!error && data) {
        return {
          id: data.id,
          productId: data.product_id,
          size: data.size,
          color: data.color,
          sku: data.sku,
          quantity: data.quantity,
          active: data.is_active,
        };
      }
    } catch (err) {
      console.warn('[Supabase] getVariantById fallback:', err);
    }
  }

  return memoryVariants.get(variantId);
}

/**
 * Authoritative checkout item retrieval directly from Supabase.
 * Unlike getProductById/getVariantById, this function DOES NOT fall back to seed data.
 * If Supabase is unavailable or data is invalid/inactive, it throws an error to prevent charging outdated prices.
 */
export async function getAuthoritativeItemDetails(
  productId: string,
  variantId: string
): Promise<{ product: Product; variant: ProductVariant }> {
  if (!isSupabaseConfigured()) {
    throw new Error('DATABASE_UNAVAILABLE: Supabase database is not configured');
  }

  const supabase = getSupabaseAdmin();

  // 1. Fetch variant directly from database
  const { data: variantRow, error: varErr } = await supabase
    .from('product_variants')
    .select('*')
    .eq('id', variantId)
    .maybeSingle();

  if (varErr) {
    throw new Error(`DATABASE_ERROR: ${varErr.message}`);
  }
  if (!variantRow) {
    throw new Error(`VARIANT_NOT_FOUND: Variant ${variantId} does not exist`);
  }
  if (!variantRow.is_active) {
    throw new Error(`VARIANT_INACTIVE: Variant ${variantId} is not active for sale`);
  }
  if (variantRow.product_id !== productId) {
    throw new Error(`VARIANT_MISMATCH: Variant ${variantId} does not belong to product ${productId}`);
  }

  // 2. Fetch product directly from database
  const { data: productRow, error: prodErr } = await supabase
    .from('products')
    .select('*')
    .eq('id', productId)
    .maybeSingle();

  if (prodErr) {
    throw new Error(`DATABASE_ERROR: ${prodErr.message}`);
  }
  if (!productRow) {
    throw new Error(`PRODUCT_NOT_FOUND: Product ${productId} does not exist`);
  }
  if (!productRow.is_published) {
    throw new Error(`PRODUCT_UNPUBLISHED: Product ${productId} is currently unpublished`);
  }

  // 3. Fetch images for product display
  const { data: imagesData } = await supabase
    .from('product_images')
    .select('*')
    .eq('product_id', productId)
    .order('display_order', { ascending: true });

  const product = mapRowToProduct(productRow, imagesData || []);
  const variant: ProductVariant = {
    id: variantRow.id,
    productId: variantRow.product_id,
    size: variantRow.size,
    color: variantRow.color || 'Jet Black',
    sku: variantRow.sku,
    quantity: variantRow.quantity,
    active: variantRow.is_active,
  };

  return { product, variant };
}

export async function updateVariantQuantity(
  variantId: string,
  quantity: number,
  active?: boolean,
  reason: string = 'MANUAL_ADJUSTMENT'
): Promise<ProductVariant | null> {
  const current = await getVariantById(variantId);
  if (!current) return null;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const prevQty = current.quantity;
    const upd: any = { quantity, updated_at: new Date().toISOString() };
    if (active !== undefined) upd.is_active = active;

    const { error: updErr } = await supabase.from('product_variants').update(upd).eq('id', variantId);
    if (!updErr) {
      // Log inventory movement audit
      await supabase.from('inventory_movements').insert({
        id: `inv_${Date.now()}`,
        variant_id: variantId,
        product_id: current.productId,
        change_quantity: quantity - prevQty,
        previous_quantity: prevQty,
        new_quantity: quantity,
        reason,
        reference_id: 'ADMIN_MANUAL_ADJUSTMENT',
      });

      return (await getVariantById(variantId)) || null;
    }
  }

  // Memory fallback
  const variant = memoryVariants.get(variantId);
  if (!variant) return null;
  variant.quantity = quantity;
  if (active !== undefined) variant.active = active;
  return variant;
}

export async function deductVariantStock(
  variantId: string,
  quantity: number,
  orderRef?: string
): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    // Use atomic RPC stored procedure
    const { error } = await supabase.rpc('deduct_variant_stock', {
      p_variant_id: variantId,
      p_quantity: quantity,
      p_order_ref: orderRef || 'STOREFRONT_CHECKOUT',
    });

    if (error) {
      console.warn('[Supabase] RPC deduct_variant_stock failed, falling back to atomic update:', error.message);
      // Fallback update
      const { data: v } = await supabase
        .from('product_variants')
        .select('quantity, product_id')
        .eq('id', variantId)
        .single();

      if (v) {
        const nextQty = Math.max(0, v.quantity - quantity);
        await supabase.from('product_variants').update({ quantity: nextQty }).eq('id', variantId);
        await supabase.from('inventory_movements').insert({
          variant_id: variantId,
          product_id: v.product_id,
          change_quantity: -quantity,
          previous_quantity: v.quantity,
          new_quantity: nextQty,
          reason: 'ORDER_PLACED',
          reference_id: orderRef,
        });
      }
    }
    return;
  }

  // Memory fallback
  const variant = memoryVariants.get(variantId);
  if (variant) {
    variant.quantity = Math.max(0, variant.quantity - quantity);
  }
}

export async function getInventoryMatrix() {
  const products = await getAllProductsAdmin();
  const matrix = [];

  for (const prod of products) {
    const variants = await getVariantsForProduct(prod.id);
    const totalStock = variants.reduce((acc, v) => acc + v.quantity, 0);
    matrix.push({
      product: prod,
      variants,
      totalStock,
      lowStockVariants: variants.filter((v) => v.quantity <= 5),
    });
  }

  return matrix;
}

// ====================================================================
// 3. ORDER OPERATIONS
// ====================================================================

export async function hasIdempotencyKey(key: string): Promise<boolean> {
  if (inMemoryProcessedKeys.has(key)) return true;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('orders')
        .select('id')
        .eq('idempotency_key', key)
        .maybeSingle();
      return Boolean(data);
    } catch (err) {
      console.warn('[Supabase] hasIdempotencyKey fallback:', err);
    }
  }

  return false;
}

export async function getOrderByKey(key: string): Promise<Order | null> {
  const memOrder = Array.from(inMemoryOrders.values()).find((o) => o.idempotencyKey === key);
  if (memOrder) return memOrder;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('idempotency_key', key)
        .maybeSingle();

      if (data) {
        return mapRowToOrder(data);
      }
    } catch (err) {
      console.warn('[Supabase] getOrderByKey fallback:', err);
    }
  }

  return null;
}

function isTestOrderRow(row: any): boolean {
  if (row.is_test) return true;
  const notes = (row.notes || '').toUpperCase();
  if (notes.includes('[TEST_ORDER]') || notes.includes('[TEST]') || notes.includes('[DUMMY]')) return true;
  const email = (row.customer_email || '').toLowerCase();
  if (email.endsWith('@example.com') || email.endsWith('@test.com') || email.endsWith('@dummy.com')) return true;
  const name = (row.customer_full_name || '').toLowerCase();
  if (name.includes('test order') || name.includes('dummy') || name.includes('test user')) return true;
  const ref = (row.order_ref || '').toUpperCase();
  if (ref.includes('-TEST-') || ref.includes('RACE')) return true;
  return false;
}

function isArchivedOrderRow(row: any): boolean {
  if (row.is_archived) return true;
  const notes = (row.notes || '').toUpperCase();
  return notes.includes('[ARCHIVED]') || notes.includes('[ARCHIVE]');
}

function mapRowToOrder(row: any): Order {
  return {
    id: row.id,
    orderRef: row.order_ref,
    userId: row.user_id || undefined,
    customer: {
      fullName: row.customer_full_name,
      mobile: row.customer_mobile,
      email: row.customer_email || undefined,
      houseFlat: row.house_flat,
      streetLocality: row.street_locality,
      city: row.city,
      state: row.state,
      pinCode: row.pin_code,
      deliveryInstructions: row.delivery_instructions || undefined,
    },
    items: (row.order_items || []).map((it: any) => ({
      productId: it.product_id,
      variantId: it.variant_id,
      sku: it.sku || '',
      name: it.name,
      slug: '',
      size: it.size,
      color: it.color || 'Jet Black',
      quantity: it.quantity,
      unitPricePaise: it.unit_price_paise,
      totalPricePaise: it.total_price_paise,
      image: it.image_url || '',
    })),
    subtotalPaise: row.subtotal_paise,
    deliveryChargePaise: row.delivery_charge_paise || 0,
    taxPaise: row.tax_paise || 0,
    totalPaise: row.total_paise,
    paymentMethod: row.payment_method as any,
    paymentStatus: row.payment_status as any,
    fulfilmentStatus: row.fulfilment_status as any,
    courierName: row.courier_name || undefined,
    trackingId: row.tracking_id || undefined,
    trackingUrl: row.tracking_url || undefined,
    razorpayOrderId: row.razorpay_order_id || undefined,
    razorpayPaymentId: row.razorpay_payment_id || undefined,
    notes: row.notes || undefined,
    isTest: isTestOrderRow(row),
    isArchived: isArchivedOrderRow(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveOrder(order: Order & { idempotencyKey: string }): Promise<void> {
  inMemoryOrders.set(order.id, order);
  inMemoryProcessedKeys.add(order.idempotencyKey);

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      // 1. Insert order
      const insertPayload: any = {
        id: order.id,
        order_ref: order.orderRef,
        customer_full_name: order.customer.fullName,
        customer_mobile: order.customer.mobile,
        customer_email: order.customer.email || null,
        house_flat: order.customer.houseFlat,
        street_locality: order.customer.streetLocality,
        city: order.customer.city,
        state: order.customer.state,
        pin_code: order.customer.pinCode,
        delivery_instructions: order.customer.deliveryInstructions || null,
        subtotal_paise: order.subtotalPaise,
        delivery_charge_paise: order.deliveryChargePaise,
        tax_paise: order.taxPaise,
        total_paise: order.totalPaise,
        payment_method: order.paymentMethod,
        payment_status: order.paymentStatus,
        fulfilment_status: order.fulfilmentStatus,
        razorpay_order_id: order.razorpayOrderId || null,
        idempotency_key: order.idempotencyKey,
        created_at: order.createdAt,
        updated_at: order.updatedAt,
      };

      if (order.userId) {
        insertPayload.user_id = order.userId;
      }

      let { error: orderErr } = await supabase.from('orders').insert(insertPayload);

      // Graceful fallback if database user_id migration has not yet been executed
      if (orderErr && orderErr.message?.includes('user_id') && insertPayload.user_id) {
        console.warn('[Supabase] user_id column not yet present, retrying without user_id:', orderErr.message);
        delete insertPayload.user_id;
        const retry = await supabase.from('orders').insert(insertPayload);
        orderErr = retry.error;
      }

      if (orderErr) {
        console.error('[Supabase] Failed to save order:', orderErr.message);
        throw new Error(`Failed to save order in database: ${orderErr.message}`);
      }

      // 2. Insert order items
      if (order.items && order.items.length > 0) {
        const itemRows = order.items.map((item, idx) => ({
          id: `item_${order.id}_${idx}`,
          order_id: order.id,
          product_id: item.productId,
          variant_id: item.variantId,
          sku: item.sku,
          name: item.name,
          size: item.size,
          color: item.color,
          unit_price_paise: item.unitPricePaise,
          quantity: item.quantity,
          total_price_paise: item.totalPricePaise,
          image_url: item.image,
        }));
        await supabase.from('order_items').insert(itemRows);
      }

      // 3. Log initial status history
      await supabase.from('order_status_history').insert({
        order_id: order.id,
        previous_status: null,
        new_status: order.fulfilmentStatus,
        change_type: 'FULFILMENT',
        notes: `Order created via ${order.paymentMethod}`,
        changed_by: 'system',
      });
    } catch (err) {
      console.error('[Supabase] saveOrder unexpected error:', err);
    }
  }
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  const mem = inMemoryOrders.get(orderId);
  if (mem) return mem;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', orderId)
        .maybeSingle();

      if (data) {
        const order = mapRowToOrder(data);
        inMemoryOrders.set(orderId, order);
        return order;
      }
    } catch (err) {
      console.warn('[Supabase] getOrderById fallback:', err);
    }
  }

  return null;
}

export async function getOrderByRef(orderRef: string): Promise<Order | null> {
  ensureDemoOrdersSeeded();
  const mem = Array.from(inMemoryOrders.values()).find(
    (o) => o.orderRef.toUpperCase() === orderRef.toUpperCase()
  );
  if (mem) return mem;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_ref', orderRef.toUpperCase())
        .maybeSingle();

      if (data) {
        const order = mapRowToOrder(data);
        inMemoryOrders.set(order.id, order);
        return order;
      }
    } catch (err) {
      console.warn('[Supabase] getOrderByRef fallback:', err);
    }
  }

  return null;
}

export async function getOrderByRazorpayOrderId(rzpOrderId: string): Promise<Order | null> {
  const mem = Array.from(inMemoryOrders.values()).find((o) => o.razorpayOrderId === rzpOrderId);
  if (mem) return mem;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('razorpay_order_id', rzpOrderId)
        .maybeSingle();

      if (data) {
        const order = mapRowToOrder(data);
        inMemoryOrders.set(order.id, order);
        return order;
      }
    } catch (err) {
      console.warn('[Supabase] getOrderByRazorpayOrderId fallback:', err);
    }
  }

  return null;
}

export async function updateOrder(
  orderId: string,
  updates: Partial<Order>,
  changedBy: string = 'admin'
): Promise<Order | null> {
  const existing = await getOrderById(orderId);
  if (!existing) return null;

  const updated: Order = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  inMemoryOrders.set(orderId, updated);

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const dbUpdates: any = { updated_at: updated.updatedAt };

      if (updates.paymentStatus) dbUpdates.payment_status = updates.paymentStatus;
      if (updates.fulfilmentStatus) dbUpdates.fulfilment_status = updates.fulfilmentStatus;
      if (updates.courierName !== undefined) dbUpdates.courier_name = updates.courierName;
      if (updates.trackingId !== undefined) dbUpdates.tracking_id = updates.trackingId;
      if (updates.trackingUrl !== undefined) dbUpdates.tracking_url = updates.trackingUrl;
      if (updates.razorpayPaymentId) dbUpdates.razorpay_payment_id = updates.razorpayPaymentId;
      if (updates.notes !== undefined) dbUpdates.notes = updates.notes;

      await supabase.from('orders').update(dbUpdates).eq('id', orderId);

      // Audit status transition in history
      if (updates.fulfilmentStatus && updates.fulfilmentStatus !== existing.fulfilmentStatus) {
        await supabase.from('order_status_history').insert({
          order_id: orderId,
          previous_status: existing.fulfilmentStatus,
          new_status: updates.fulfilmentStatus,
          change_type: 'FULFILMENT',
          notes: updates.notes || `Status changed to ${updates.fulfilmentStatus}`,
          changed_by: changedBy,
        });
      }

      if (updates.paymentStatus && updates.paymentStatus !== existing.paymentStatus) {
        await supabase.from('order_status_history').insert({
          order_id: orderId,
          previous_status: existing.paymentStatus,
          new_status: updates.paymentStatus,
          change_type: 'PAYMENT',
          notes: `Payment status updated to ${updates.paymentStatus}`,
          changed_by: changedBy,
        });
      }
    } catch (err) {
      console.error('[Supabase] updateOrder failed:', err);
    }
  }

  return updated;
}

/**
 * Identify whether an order is a test/dummy order safely.
 * Never assumes old orders are dummy orders. Requires clear test markers.
 */
export function isTestOrder(order: Order): boolean {
  if (order.isTest) return true;
  const notes = (order.notes || '').toUpperCase();
  if (notes.includes('[TEST_ORDER]') || notes.includes('[TEST]') || notes.includes('[DUMMY]') || notes.includes('[ARCHIVED_TEST_ORDER]')) return true;
  const email = (order.customer.email || '').toLowerCase();
  if (email.endsWith('@example.com') || email.endsWith('@test.com') || email.endsWith('@dummy.com')) return true;
  const name = order.customer.fullName.toLowerCase();
  if (name.includes('test order') || name.includes('dummy') || name.includes('test user')) return true;
  const ref = order.orderRef.toUpperCase();
  if (ref.includes('-TEST-') || ref.includes('RACE')) return true;
  return false;
}

/**
 * Explicitly tag or untag an order as a test order.
 */
export async function markOrderAsTest(
  orderId: string,
  isTest: boolean = true
): Promise<{ success: boolean; order?: Order; error?: string }> {
  const order = await getOrderById(orderId);
  if (!order) {
    return { success: false, error: 'Order not found' };
  }

  let currentNotes = order.notes || '';
  if (isTest && !currentNotes.includes('[TEST_ORDER]')) {
    currentNotes = `[TEST_ORDER] ${currentNotes}`.trim();
  } else if (!isTest && currentNotes.includes('[TEST_ORDER]')) {
    currentNotes = currentNotes.replace(/\[TEST_ORDER\]/g, '').trim();
  }

  const updated = await updateOrder(orderId, { notes: currentNotes });
  if (updated) {
    updated.isTest = isTest;
  }
  return { success: true, order: updated || undefined };
}

/**
 * Safely delete or archive a verified test order.
 * CRITICAL SAFETY RULES:
 * 1. Blocks deletion of genuine production orders.
 * 2. Restores deducted inventory units to keep inventory consistent.
 * 3. Supports permanent deletion (for test data cleanup) or safe archiving.
 */
export async function deleteTestOrder(
  orderId: string,
  hardDelete: boolean = false
): Promise<{ success: boolean; error?: string; restoredStockUnits?: number; message?: string }> {
  const order = await getOrderById(orderId);
  if (!order) {
    return { success: false, error: 'Order not found' };
  }

  // CRITICAL PRODUCTION SAFETY: Verify order is a test order
  if (!isTestOrder(order)) {
    return {
      success: false,
      error: 'CRITICAL SAFETY GUARD: Genuine customer orders cannot be deleted. Only verified test orders can be removed or archived.',
    };
  }

  // Restore inventory if stock was deducted for this test order
  let restoredStockUnits = 0;
  if (order.fulfilmentStatus !== 'CANCELLED') {
    for (const item of order.items) {
      if (item.variantId) {
        const variant = await getVariantById(item.variantId);
        if (variant) {
          await updateVariantQuantity(
            item.variantId,
            variant.quantity + item.quantity,
            undefined,
            'ORDER_CANCELLED'
          );
          restoredStockUnits += item.quantity;
        }
      }
    }
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();

    if (hardDelete) {
      // Hard delete: delete from orders table (cascades to order_items, payments, order_status_history)
      const { error: delErr } = await supabase.from('orders').delete().eq('id', orderId);
      if (delErr) {
        return { success: false, error: `Database delete failed: ${delErr.message}` };
      }
      inMemoryOrders.delete(orderId);
      return {
        success: true,
        restoredStockUnits,
        message: `Test order ${order.orderRef} permanently deleted and ${restoredStockUnits} stock units restored.`,
      };
    } else {
      // Soft delete / archive
      const archivedNotes = `[ARCHIVED_TEST_ORDER] ${order.notes || ''}`.trim();
      const updated = await updateOrder(orderId, {
        fulfilmentStatus: 'CANCELLED',
        notes: archivedNotes,
      });
      return {
        success: true,
        restoredStockUnits,
        message: `Test order ${order.orderRef} archived and ${restoredStockUnits} stock units restored.`,
      };
    }
  }

  // Memory fallback
  inMemoryOrders.delete(orderId);
  return {
    success: true,
    restoredStockUnits,
    message: `Test order ${order.orderRef} removed from memory store.`,
  };
}

export function isOrderArchived(order: Order): boolean {
  if (order.isArchived) return true;
  const notes = (order.notes || '').toUpperCase();
  return notes.includes('[ARCHIVED]') || notes.includes('[ARCHIVE]');
}

export async function archiveOrder(orderId: string, archive: boolean = true): Promise<Order | null> {
  const order = await getOrderById(orderId);
  if (!order) return null;

  let currentNotes = order.notes || '';
  if (archive) {
    if (!currentNotes.toUpperCase().includes('[ARCHIVED]')) {
      currentNotes = currentNotes ? `[ARCHIVED] ${currentNotes}` : '[ARCHIVED]';
    }
  } else {
    // Restore: strip [ARCHIVED] and [ARCHIVE]
    currentNotes = currentNotes
      .replace(/\[ARCHIVED\]/gi, '')
      .replace(/\[ARCHIVE\]/gi, '')
      .trim();
  }

  const updated = await updateOrder(orderId, { notes: currentNotes });
  if (updated) {
    updated.isArchived = archive;
    inMemoryOrders.set(orderId, updated);
  }
  return updated;
}

export interface OrderDeletionEligibility {
  canPermanentlyDelete: boolean;
  reason: string;
  suggestArchive: boolean;
}

export function checkOrderDeletionEligibility(order: Order): OrderDeletionEligibility {
  // 1. Financial Record Protection
  // If payment status is PAID, REFUNDED or has an active Razorpay payment record
  if (order.paymentStatus === 'PAID' || order.paymentStatus === 'REFUNDED' || Boolean(order.razorpayPaymentId)) {
    return {
      canPermanentlyDelete: false,
      reason: `This order contains verified payment records (Payment Status: ${order.paymentStatus}${
        order.razorpayPaymentId ? `, Payment ID: ${order.razorpayPaymentId}` : ''
      }). Indian GST regulations, financial accounting standards, and Razorpay merchant compliance mandate retaining all monetary transaction records for audit compliance. Permanent deletion is blocked to prevent loss of financial audit history. You can safely Archive this order instead to remove it from active operational views.`,
      suggestArchive: true,
    };
  }

  // 2. Active Customer Order Protection
  // Live customer orders that are in CONFIRMED, PROCESSING, SHIPPED, or DELIVERED status
  if (!order.isTest && order.fulfilmentStatus !== 'CANCELLED') {
    return {
      canPermanentlyDelete: false,
      reason: `This is an active live customer order (Fulfillment Status: ${order.fulfilmentStatus}). Customer order history and delivery tracking must be preserved for customer service, delivery proof, and dispute defense. You can safely Archive this order instead.`,
      suggestArchive: true,
    };
  }

  // 3. Eligible for permanent delete (unpaid test/dummy orders or cancelled records with no payment liability)
  return {
    canPermanentlyDelete: true,
    reason: `This order has no verified monetary transactions or active customer fulfillment liabilities. It is eligible for permanent removal.`,
    suggestArchive: false,
  };
}

export async function deleteOrder(
  orderId: string,
  hardDelete: boolean = false
): Promise<{
  success: boolean;
  canPermanentlyDelete?: boolean;
  error?: string;
  message?: string;
  suggestArchive?: boolean;
  archived?: boolean;
  permanentlyDeleted?: boolean;
}> {
  const order = await getOrderById(orderId);
  if (!order) {
    return { success: false, error: 'Order not found' };
  }

  // If hardDelete is false, safely archive the order
  if (!hardDelete) {
    const archived = await archiveOrder(orderId, true);
    if (!archived) {
      return { success: false, error: 'Failed to archive order' };
    }
    return {
      success: true,
      archived: true,
      permanentlyDeleted: false,
      message: `Order ${order.orderRef} was safely archived. All financial, audit, and customer records remain preserved.`,
    };
  }

  // Server-side recheck of authorization and eligibility
  const eligibility = checkOrderDeletionEligibility(order);
  if (!eligibility.canPermanentlyDelete) {
    return {
      success: false,
      canPermanentlyDelete: false,
      error: eligibility.reason,
      suggestArchive: true,
    };
  }

  // Permanently delete eligible order
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error: delErr } = await supabase.from('orders').delete().eq('id', orderId);
    if (delErr) {
      return { success: false, error: `Database delete failed: ${delErr.message}` };
    }
  }

  inMemoryOrders.delete(orderId);
  return {
    success: true,
    archived: false,
    permanentlyDeleted: true,
    message: `Order ${order.orderRef} was permanently deleted from the database.`,
  };
}

/**
 * Concurrency-Safe Atomic Transition: PENDING -> PAID
 * Guarantees that even if simultaneous requests (e.g. client verification redirect and Razorpay webhook)
 * arrive at the exact same millisecond, only ONE request can claim the transition.
 * The winning request gets success: true.
 * All subsequent or concurrent attempts receive success: false, alreadyPaid: true.
 */
export async function transitionOrderToPaid(
  orderId: string,
  razorpayPaymentId: string
): Promise<{ success: boolean; order: Order | null; alreadyPaid: boolean }> {
  const existing = await getOrderById(orderId);
  if (!existing) {
    return { success: false, order: null, alreadyPaid: false };
  }

  if (existing.paymentStatus === 'PAID') {
    return { success: false, order: existing, alreadyPaid: true };
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const now = new Date().toISOString();

      // Atomic conditional update in PostgreSQL: only updates if payment_status != 'PAID'
      const { data, error } = await supabase
        .from('orders')
        .update({
          payment_status: 'PAID',
          razorpay_payment_id: razorpayPaymentId,
          updated_at: now,
        })
        .eq('id', orderId)
        .neq('payment_status', 'PAID')
        .select('*, order_items(*)')
        .single();

      if (error || !data) {
        // Query matched 0 rows because another concurrent thread already changed status to PAID
        const recheck = await getOrderById(orderId);
        if (recheck?.paymentStatus === 'PAID') {
          return { success: false, order: recheck, alreadyPaid: true };
        }
        return { success: false, order: existing, alreadyPaid: false };
      }

      const updatedOrder = mapRowToOrder(data);
      inMemoryOrders.set(orderId, updatedOrder);

      // Audit status transition in history
      await supabase.from('order_status_history').insert({
        order_id: orderId,
        previous_status: existing.paymentStatus,
        new_status: 'PAID',
        change_type: 'PAYMENT',
        notes: `Payment status atomically transitioned to PAID with ID ${razorpayPaymentId}`,
        changed_by: 'system_payment_gateway',
      });

      return { success: true, order: updatedOrder, alreadyPaid: false };
    } catch (err) {
      console.error('[Supabase] transitionOrderToPaid failed:', err);
    }
  }

  // In-Memory atomic transition check
  const currentMem = inMemoryOrders.get(orderId);
  if (!currentMem) {
    return { success: false, order: null, alreadyPaid: false };
  }
  if (currentMem.paymentStatus === 'PAID') {
    return { success: false, order: currentMem, alreadyPaid: true };
  }

  const updatedMem: Order = {
    ...currentMem,
    paymentStatus: 'PAID',
    razorpayPaymentId,
    updatedAt: new Date().toISOString(),
  };
  inMemoryOrders.set(orderId, updatedMem);

  return { success: true, order: updatedMem, alreadyPaid: false };
}

export async function getAllOrders(): Promise<Order[]> {
  ensureDemoOrdersSeeded();

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        const orders = data.map(mapRowToOrder);
        orders.forEach((o) => inMemoryOrders.set(o.id, o));
        return orders;
      }
    } catch (err) {
      console.warn('[Supabase] getAllOrders error, using memory:', err);
    }
  }

  return Array.from(inMemoryOrders.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getOrdersByUserId(userId: string, limit: number = 50): Promise<Order[]> {
  if (!userId) return [];
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 50);

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (!error && data) {
        const orders = data.map(mapRowToOrder);
        orders.forEach((o) => inMemoryOrders.set(o.id, o));
        return orders;
      }
    } catch (err) {
      console.warn('[Supabase] getOrdersByUserId error, using memory:', err);
    }
  }

  return Array.from(inMemoryOrders.values())
    .filter((o) => o.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, safeLimit);
}

// ====================================================================
// 4. PAYMENT OPERATIONS
// ====================================================================

export async function savePayment(payment: PaymentRecord): Promise<void> {
  inMemoryPayments.set(payment.orderId, payment);

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      await supabase.from('payments').upsert({
        id: payment.id,
        order_id: payment.orderId,
        order_ref: payment.orderRef,
        razorpay_order_id: payment.razorpayOrderId,
        razorpay_payment_id: payment.razorpayPaymentId || null,
        razorpay_signature: payment.razorpaySignature || null,
        amount_paise: payment.amountPaise,
        currency: payment.currency || 'INR',
        status: payment.status,
        verified: payment.verified,
        verified_at: payment.verified ? new Date().toISOString() : null,
        created_at: payment.createdAt,
        updated_at: payment.updatedAt,
      });
    } catch (err) {
      console.error('[Supabase] savePayment failed:', err);
    }
  }
}

export async function getPaymentByOrderId(orderId: string): Promise<PaymentRecord | null> {
  const mem = inMemoryPayments.get(orderId);
  if (mem) return mem;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      if (data) {
        return {
          id: data.id,
          orderId: data.order_id,
          orderRef: data.order_ref,
          razorpayOrderId: data.razorpay_order_id,
          razorpayPaymentId: data.razorpay_payment_id || undefined,
          razorpaySignature: data.razorpay_signature || undefined,
          verified: data.verified,
          amountPaise: data.amount_paise,
          currency: data.currency,
          status: data.status as any,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        };
      }
    } catch (err) {
      console.warn('[Supabase] getPaymentByOrderId fallback:', err);
    }
  }

  return null;
}

export async function updatePayment(
  orderId: string,
  updates: Partial<PaymentRecord>
): Promise<void> {
  const existing = await getPaymentByOrderId(orderId);
  if (existing) {
    const updated: PaymentRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    inMemoryPayments.set(orderId, updated);
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const dbUpdates: any = { updated_at: new Date().toISOString() };
      if (updates.razorpayPaymentId) dbUpdates.razorpay_payment_id = updates.razorpayPaymentId;
      if (updates.razorpaySignature) dbUpdates.razorpay_signature = updates.razorpaySignature;
      if (updates.status) dbUpdates.status = updates.status;
      if (updates.verified !== undefined) {
        dbUpdates.verified = updates.verified;
        if (updates.verified) dbUpdates.verified_at = new Date().toISOString();
      }

      await supabase.from('payments').update(dbUpdates).eq('order_id', orderId);
    } catch (err) {
      console.error('[Supabase] updatePayment failed:', err);
    }
  }
}

// ====================================================================
// 5. CUSTOM DESIGN ENQUIRIES
// ====================================================================

export async function saveCustomDesignEnquiry(
  enquiry: Omit<CustomDesignEnquiry, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'enquiryRef'> & { enquiryRef?: string }
): Promise<CustomDesignEnquiry> {
  const id = `cde_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const ref = enquiry.enquiryRef || `LYV-CUST-${Date.now().toString(36).toUpperCase()}`;

  const record: CustomDesignEnquiry = {
    id,
    ...enquiry,
    enquiryRef: ref,
    status: 'NEW',
    createdAt: now,
    updatedAt: now,
  };

  inMemoryEnquiries.set(id, record);

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      await supabase.from('custom_design_enquiries').insert({
        id,
        enquiry_ref: record.enquiryRef,
        apparel_id: record.apparelId,
        apparel_name: record.apparelName,
        fabric: record.fabric,
        description: record.description || null,
        reference_file_name: record.referenceFileName || null,
        reference_file_url: record.referenceFileUrl || null,
        customer_name: record.customerName || null,
        customer_phone: record.customerPhone || null,
        whatsapp_url: record.whatsappUrl || null,
        status: record.status,
        created_at: now,
        updated_at: now,
      });
    } catch (err) {
      console.error('[Supabase] saveCustomDesignEnquiry error:', err);
    }
  }

  return record;
}

export async function getAllCustomEnquiries(): Promise<CustomDesignEnquiry[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('custom_design_enquiries')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        return data.map((d) => ({
          id: d.id,
          enquiryRef: d.enquiry_ref,
          apparelId: d.apparel_id,
          apparelName: d.apparel_name,
          fabric: d.fabric,
          description: d.description || undefined,
          referenceFileName: d.reference_file_name || undefined,
          referenceFileUrl: d.reference_file_url || undefined,
          customerName: d.customer_name || undefined,
          customerPhone: d.customer_phone || undefined,
          whatsappUrl: d.whatsapp_url || undefined,
          status: d.status,
          createdAt: d.created_at,
          updatedAt: d.updated_at,
        }));
      }
    } catch (err) {
      console.warn('[Supabase] getAllCustomEnquiries fallback:', err);
    }
  }

  return Array.from(inMemoryEnquiries.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

// Backward compatibility export
export { inMemoryOrders, inMemoryPayments };
