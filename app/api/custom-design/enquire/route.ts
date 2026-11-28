import { NextRequest, NextResponse } from 'next/server';
import { saveCustomDesignEnquiry } from '@/lib/db/repository';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';
import {
  validateUploadedFile,
  type VerifiedImageType,
} from '@/lib/security/upload-validation';

const CUSTOM_DESIGN_ALLOWED_TYPES: VerifiedImageType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];
// Application-level per-file limit (note: Vercel Serverless Functions enforce a ~4.5 MB
// platform request-body limit before application-level validation runs).
const MAX_CUSTOM_DESIGN_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_NAME_LENGTH = 100;
const MAX_PHONE_LENGTH = 20;

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const rateLimitResult = await checkRateLimit({
      endpoint: 'custom_design_enquire',
      identifier: clientIp,
      limit: 5,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
    });

    if (!rateLimitResult.allowed) {
      return createRateLimitErrorResponse(rateLimitResult);
    }

    let apparelId = 'oversized_tee';
    let apparelName = 'Oversized Tee';
    let fabric = '240 GSM French Terry Cotton';
    let description = '';
    let customerName = '';
    let customerPhone = '';
    let referenceFileName: string | undefined;
    let referenceFileUrl: string | undefined;
    let uploadedStoragePath: string | undefined;

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      apparelId = String(formData.get('apparelId') || apparelId).slice(0, 64);
      apparelName = String(formData.get('apparelName') || apparelName).slice(0, 100);
      fabric = String(formData.get('fabric') || fabric).slice(0, 100);
      description = String(formData.get('description') || '').trim();
      customerName = String(formData.get('customerName') || '').trim();
      customerPhone = String(formData.get('customerPhone') || '').trim();

      const uploadedEntries = [
        ...formData.getAll('file'),
        ...formData.getAll('files'),
      ].filter((entry): entry is File => entry instanceof File && entry.size > 0);

      if (uploadedEntries.length > 1) {
        return NextResponse.json(
          { success: false, error: 'Only one reference image is allowed per enquiry' },
          { status: 400 }
        );
      }

      const file = uploadedEntries[0] || null;
      if (file) {
        const validation = await validateUploadedFile(file, {
          allowedTypes: CUSTOM_DESIGN_ALLOWED_TYPES,
          maxBytes: MAX_CUSTOM_DESIGN_BYTES,
        });

        if (!validation.valid || !validation.buffer || !validation.extension || !validation.mimeType) {
          return NextResponse.json(
            { success: false, error: validation.error || 'Invalid reference image' },
            { status: 400 }
          );
        }

        referenceFileName = `enquiry_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${validation.extension}`;

        if (isSupabaseConfigured()) {
          try {
            const supabase = getSupabaseAdmin();
            const { error: uploadErr } = await supabase.storage
              .from('custom-designs')
              .upload(referenceFileName, validation.buffer, {
                contentType: validation.mimeType,
                upsert: true,
              });

            if (!uploadErr) {
              uploadedStoragePath = referenceFileName;
              const { data: signedData } = await supabase.storage
                .from('custom-designs')
                .createSignedUrl(referenceFileName, 60 * 60 * 24 * 7); // 7-day signed URL for private studio review
              referenceFileUrl = signedData?.signedUrl;
            } else {
              console.warn('[Supabase Storage] Custom design upload warning:', uploadErr.message);
            }
          } catch (storageErr) {
            console.warn('[Supabase Storage] Error storing custom reference image:', storageErr);
          }
        }
      }
    } else {
      const body = await req.json().catch(() => ({}));
      apparelId = typeof body?.apparelId === 'string' ? body.apparelId.slice(0, 64) : apparelId;
      apparelName = typeof body?.apparelName === 'string' ? body.apparelName.slice(0, 100) : apparelName;
      fabric = typeof body?.fabric === 'string' ? body.fabric.slice(0, 100) : fabric;
      description = typeof body?.description === 'string' ? body.description.trim() : '';
      customerName = typeof body?.customerName === 'string' ? body.customerName.trim() : '';
      customerPhone = typeof body?.customerPhone === 'string' ? body.customerPhone.trim() : '';
      // Never accept arbitrary referenceFileUrl injection from JSON payloads
      referenceFileUrl = undefined;
      referenceFileName = undefined;
    }

    if (description.length > MAX_DESCRIPTION_LENGTH) {
      return NextResponse.json(
        { success: false, error: `Description must be at most ${MAX_DESCRIPTION_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (customerName.length > MAX_NAME_LENGTH) {
      return NextResponse.json(
        { success: false, error: `Name must be at most ${MAX_NAME_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (customerPhone.length > MAX_PHONE_LENGTH) {
      return NextResponse.json(
        { success: false, error: `Phone number must be at most ${MAX_PHONE_LENGTH} characters` },
        { status: 400 }
      );
    }

    // Build the WhatsApp message and link
    const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '6300107759';
    const lines = [
      'Hello LYVEN! I would like to enquire about a custom apparel design.',
      '',
      `Product: ${apparelName} (${fabric})`,
    ];

    if (description) {
      lines.push('', `My idea: ${description}`);
    }

    if (referenceFileUrl) {
      lines.push('', `Reference Artwork: ${referenceFileUrl}`);
    } else if (referenceFileName) {
      lines.push('', `Reference file: Attached "${referenceFileName}"`);
    }

    lines.push('', 'Please help me discuss the design, preview, and pricing.');

    const whatsappMessage = lines.join('\n');
    const whatsappUrl = `https://wa.me/91${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`;

    // Persist enquiry record to Supabase; clean up uploaded object if DB persistence fails
    let saved;
    try {
      saved = await saveCustomDesignEnquiry({
        apparelId,
        apparelName,
        fabric,
        description,
        customerName,
        customerPhone,
        referenceFileName,
        referenceFileUrl,
        whatsappUrl,
      });
    } catch (dbErr) {
      if (uploadedStoragePath && isSupabaseConfigured()) {
        try {
          const supabase = getSupabaseAdmin();
          const { error: removeErr } = await supabase.storage
            .from('custom-designs')
            .remove([uploadedStoragePath]);
          if (removeErr) {
            console.warn('[Supabase Storage] Failed to clean up orphaned custom design file:', removeErr.message);
          }
        } catch (cleanupErr: any) {
          console.warn(
            '[Supabase Storage] Exception cleaning up orphaned custom design file:',
            cleanupErr?.message || 'unknown'
          );
        }
      }
      throw dbErr;
    }

    return NextResponse.json({
      success: true,
      message: 'Custom design enquiry persisted successfully',
      data: saved,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error('[Custom Design Enquiry] Unexpected error:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Failed to submit enquiry' },
      { status: 500 }
    );
  }
}
