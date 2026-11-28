import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getInventoryMatrix, updateVariantQuantity, getProductById } from '@/lib/db/repository';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

async function checkAdminApiRateLimit(req: NextRequest): Promise<Response | null> {
  const result = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 120,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  return result.allowed ? null : createRateLimitErrorResponse(result);
}

export async function GET(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const rateLimitResp = await checkAdminApiRateLimit(req);
  if (rateLimitResp) return rateLimitResp;

  const inventory = await getInventoryMatrix();

  return NextResponse.json({
    success: true,
    data: inventory,
  });
}

export async function PATCH(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const rateLimitResp = await checkAdminApiRateLimit(req);
  if (rateLimitResp) return rateLimitResp;

  try {
    const body = await req.json();
    const { variantId, quantity, active } = body;

    if (!variantId) {
      return NextResponse.json({ success: false, error: 'Variant ID is required' }, { status: 400 });
    }

    let q: number | undefined;
    if (quantity !== undefined) {
      q = parseInt(quantity, 10);
      if (isNaN(q) || q < 0) {
        return NextResponse.json({ success: false, error: 'Invalid stock quantity' }, { status: 400 });
      }
    }

    const updated = await updateVariantQuantity(variantId, q ?? 0, active !== undefined ? Boolean(active) : undefined);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Variant not found' }, { status: 404 });
    }

    // Invalidate public storefront caches
    try {
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/search');

      const parentProduct = await getProductById(updated.productId);
      if (parentProduct?.slug) {
        revalidatePath(`/products/${parentProduct.slug}`);
      }
    } catch (revalErr) {
      console.warn('[Cache Revalidation] Failed in PATCH /api/admin/inventory:', revalErr);
    }

    return NextResponse.json({
      success: true,
      message: `Stock updated for ${updated.sku}`,
      data: updated,
    });
  } catch (err: any) {
    console.error('[Admin Inventory PATCH] Unexpected error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to update inventory' }, { status: 500 });
  }
}
