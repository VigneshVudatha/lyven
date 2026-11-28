import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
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

const ALLOWED_MIME_TYPES: VerifiedImageType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];
// Application-level per-file and total-batch limits sized for Vercel's ~4.5 MB
// serverless request-body limit (accounting for multipart overhead).
const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_TOTAL_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB total per request
const MAX_FILES_PER_REQUEST = 10;

export async function POST(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const clientIp = extractClientIp(req);
  const rateLimitResult = await checkRateLimit({
    endpoint: 'admin_upload',
    identifier: clientIp,
    limit: 30,
    window: '10 m',
    windowMs: 10 * 60 * 1000,
    failureMode: 'fail-open',
  });

  if (!rateLimitResult.allowed) {
    return createRateLimitErrorResponse(rateLimitResult);
  }

  try {
    const formData = await req.formData();

    // Support both multiple files ('files') and legacy single file ('file')
    const incomingFiles = formData.getAll('files').filter((f): f is File => f instanceof File);
    const singleFile = formData.get('file');

    const filesToUpload: File[] =
      incomingFiles.length > 0
        ? incomingFiles
        : singleFile instanceof File
        ? [singleFile]
        : [];

    if (filesToUpload.length === 0) {
      return NextResponse.json({ success: false, error: 'No files uploaded' }, { status: 400 });
    }

    if (filesToUpload.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json(
        { success: false, error: `Maximum ${MAX_FILES_PER_REQUEST} files allowed per request` },
        { status: 400 }
      );
    }

    const totalUploadBytes = filesToUpload.reduce((sum, f) => sum + (f.size || 0), 0);
    if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: 'Total upload size exceeds the 4 MB per-request limit. Please upload fewer or smaller images per batch.',
        },
        { status: 413 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: 'Storage service is not configured.',
        },
        { status: 503 }
      );
    }

    const supabase = getSupabaseAdmin();
    const uploadedFiles: Array<{ url: string; path: string; name: string }> = [];
    const errors: Array<{ fileName: string; error: string }> = [];

    for (const file of filesToUpload) {
      const validation = await validateUploadedFile(file, {
        allowedTypes: ALLOWED_MIME_TYPES,
        maxBytes: MAX_FILE_SIZE_BYTES,
      });

      if (!validation.valid || !validation.buffer || !validation.extension || !validation.mimeType) {
        errors.push({
          fileName: file.name,
          error: validation.error || 'Invalid image file',
        });
        continue;
      }

      try {
        // Derive stored extension strictly from verified image type
        const safeName = `product_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${validation.extension}`;

        const { data, error } = await supabase.storage
          .from('lyven-products')
          .upload(safeName, validation.buffer, {
            contentType: validation.mimeType,
            upsert: true,
          });

        if (error) {
          errors.push({ fileName: file.name, error: 'Storage upload failed' });
          continue;
        }

        const { data: publicUrlData } = supabase.storage
          .from('lyven-products')
          .getPublicUrl(safeName);

        uploadedFiles.push({
          url: publicUrlData.publicUrl,
          path: data.path,
          name: safeName,
        });
      } catch (fileErr: any) {
        console.warn('[Admin Upload] File upload exception:', fileErr?.message || 'unknown');
        errors.push({ fileName: file.name, error: 'Upload failed' });
      }
    }

    // If all uploads failed
    if (uploadedFiles.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: errors.map((e) => `${e.fileName}: ${e.error}`).join('; ') || 'Failed to upload files',
          errors,
        },
        { status: 400 }
      );
    }

    // Success (even if partial)
    return NextResponse.json({
      success: true,
      data: {
        // Backward-compatible single-file properties
        url: uploadedFiles[0]?.url,
        path: uploadedFiles[0]?.path,
        name: uploadedFiles[0]?.name,
        // Multi-file results
        files: uploadedFiles,
        totalUploaded: uploadedFiles.length,
        errors: errors.length > 0 ? errors : undefined,
      },
    });
  } catch (err: any) {
    console.error('[Admin Upload] Unexpected error:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Image upload failed' },
      { status: 500 }
    );
  }
}
