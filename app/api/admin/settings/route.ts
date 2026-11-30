import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import {
  getStoreSettings,
  saveStoreSettings,
  recordAdminAuditLog,
} from '@/lib/db/repository';
import { isValidEmail } from '@/lib/utils';
import type { StoreSettingsData } from '@/types';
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

  const settings = await getStoreSettings();
  return NextResponse.json({ success: true, data: settings });
}

export async function PATCH(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 60,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  if (!rl.allowed) return createRateLimitErrorResponse(rl);

  try {
    const body = await req.json().catch(() => ({}));
    const current = await getStoreSettings();

    const storeName = typeof body?.storeName === 'string' ? body.storeName.trim() : current.storeName;
    const contactEmail = typeof body?.contactEmail === 'string' ? body.contactEmail.trim() : current.contactEmail;
    const supportWhatsApp = typeof body?.supportWhatsApp === 'string' ? body.supportWhatsApp.trim() : current.supportWhatsApp;
    const shippingFeePaise = Math.max(0, Math.round(Number(body?.shippingFeePaise ?? current.shippingFeePaise)));
    const freeShippingThresholdPaise = Math.max(
      0,
      Math.round(Number(body?.freeShippingThresholdPaise ?? current.freeShippingThresholdPaise))
    );
    const gstRatePercent = Number(body?.gstRatePercent ?? current.gstRatePercent);
    const gstLegalName = typeof body?.gstLegalName === 'string' ? body.gstLegalName.trim() : current.gstLegalName;
    const gstin = typeof body?.gstin === 'string' ? body.gstin.trim().toUpperCase() : current.gstin;
    const invoiceFooterNote =
      typeof body?.invoiceFooterNote === 'string' ? body.invoiceFooterNote.trim() : current.invoiceFooterNote;

    if (!storeName) {
      return NextResponse.json({ success: false, error: 'Store name is required' }, { status: 400 });
    }
    if (!isValidEmail(contactEmail)) {
      return NextResponse.json({ success: false, error: 'Valid contact email is required' }, { status: 400 });
    }
    if (!Number.isFinite(gstRatePercent) || gstRatePercent < 0 || gstRatePercent > 28) {
      return NextResponse.json({ success: false, error: 'GST rate must be between 0% and 28%' }, { status: 400 });
    }

    const nextSettings: StoreSettingsData = {
      storeName,
      contactEmail,
      supportWhatsApp,
      shippingFeePaise,
      freeShippingThresholdPaise,
      gstRatePercent,
      gstLegalName,
      gstin,
      invoiceFooterNote,
    };

    const saved = await saveStoreSettings(nextSettings, 'admin');
    await recordAdminAuditLog({
      actionType: 'SETTINGS_UPDATED',
      entityType: 'SETTINGS',
      entityId: 'general',
      metadata: {
        storeName: saved.storeName,
        shippingFeePaise: saved.shippingFeePaise,
        freeShippingThresholdPaise: saved.freeShippingThresholdPaise,
        gstRatePercent: saved.gstRatePercent,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Store settings updated successfully',
      data: saved,
    });
  } catch (err: unknown) {
    console.error('[Admin Settings PATCH] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to update settings' }, { status: 500 });
  }
}
