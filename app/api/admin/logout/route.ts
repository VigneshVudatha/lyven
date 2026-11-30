import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, isAuthenticatedAdmin } from '@/lib/admin/auth';
import { recordAdminAuditLog } from '@/lib/db/repository';

export async function POST(req: NextRequest) {
  const wasAuthed = await isAuthenticatedAdmin(req);
  if (wasAuthed) {
    await recordAdminAuditLog({
      actionType: 'ADMIN_LOGOUT',
      entityType: 'SESSION',
      adminId: 'admin',
    });
  }

  const response = NextResponse.json({
    success: true,
    message: 'Logged out successfully',
  });

  response.cookies.delete(COOKIE_NAME);
  return response;
}
