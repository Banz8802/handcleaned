import { revalidatePath } from 'next/cache';
import { authorizeVideoAdmin, videoApiError } from '@/lib/video/adminApi';
import { retryVideoProcessing } from '@/services/videoLifecycleService';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    const { assetId } = await context.params;
    const result = await retryVideoProcessing(assetId, authorization.user.email);
    revalidatePath('/admin/content');
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return videoApiError(error);
  }
}
