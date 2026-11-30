import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin';
import {
  getAllCustomEnquiries,
  updateCustomEnquiry,
  recordAdminAuditLog,
} from '@/lib/db/repository';
import { validateEnquiryTransition } from '@/lib/admin/portal-utils';
import type { CustomDesignEnquiryStatus } from '@/types';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

export async function GET(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 120,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  if (!rl.allowed) return createRateLimitErrorResponse(rl);

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = searchParams.get('status') || 'ALL';
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));

    let enquiries = await getAllCustomEnquiries();

    if (status !== 'ALL') {
      enquiries = enquiries.filter((e) => e.status === status);
    }
    if (dateFrom) {
      const fromMs = new Date(`${dateFrom}T00:00:00.000Z`).getTime();
      if (Number.isFinite(fromMs)) {
        enquiries = enquiries.filter((e) => new Date(e.createdAt).getTime() >= fromMs);
      }
    }
    if (dateTo) {
      const toMs = new Date(`${dateTo}T23:59:59.999Z`).getTime();
      if (Number.isFinite(toMs)) {
        enquiries = enquiries.filter((e) => new Date(e.createdAt).getTime() <= toMs);
      }
    }
    if (search) {
      enquiries = enquiries.filter((e) =>
        [e.enquiryRef, e.apparelName, e.customerName || '', e.customerPhone || '', e.description || '']
          .join(' ')
          .toLowerCase()
          .includes(search)
      );
    }

    const total = enquiries.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = enquiries.slice((page - 1) * limit, page * limit);

    // Generate short-lived signed URLs for private 'custom-designs' bucket files
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      await Promise.all(
        paged.map(async (enq) => {
          if (enq.referenceFileUrl && !enq.referenceFileUrl.startsWith('http')) {
            try {
              const { data } = await supabase.storage
                .from('custom-designs')
                .createSignedUrl(enq.referenceFileUrl, 3600);
              if (data?.signedUrl) {
                enq.signedArtworkUrl = data.signedUrl;
              }
            } catch {
              // Omit signed URL on failure
            }
          }
        })
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        enquiries: paged,
        pagination: { total, page, limit, totalPages },
      },
    });
  } catch (err: unknown) {
    console.error('[Admin Enquiries GET] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to fetch enquiries' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 120,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  if (!rl.allowed) return createRateLimitErrorResponse(rl);

  try {
    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const status = body?.status as CustomDesignEnquiryStatus | undefined;
    const adminNotes = typeof body?.adminNotes === 'string' ? body.adminNotes.trim() : undefined;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Enquiry ID is required' }, { status: 400 });
    }

    const all = await getAllCustomEnquiries();
    const existing = all.find((e) => e.id === id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Enquiry not found' }, { status: 404 });
    }

    if (status) {
      const check = validateEnquiryTransition(existing.status, status);
      if (!check.valid) {
        return NextResponse.json({ success: false, error: check.error }, { status: 400 });
      }
    }

    const updated = await updateCustomEnquiry(id, { status, adminNotes });
    await recordAdminAuditLog({
      actionType: 'ENQUIRY_UPDATED',
      entityType: 'ENQUIRY',
      entityId: existing.enquiryRef,
      metadata: {
        id,
        previousStatus: existing.status,
        newStatus: status || existing.status,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Enquiry updated successfully',
      data: updated,
    });
  } catch (err: unknown) {
    console.error('[Admin Enquiries PATCH] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to update enquiry' }, { status: 500 });
  }
}
