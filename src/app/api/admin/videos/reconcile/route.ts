import { authorizeVideoAdmin, videoApiError } from '@/lib/video/adminApi';
import { queueVideoReconciliationScan } from '@/services/videoLifecycleService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    const result = await queueVideoReconciliationScan(authorization.user.email);
    return Response.json(result, { status: 202, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return videoApiError(error);
  }
}
