import { revalidatePath } from 'next/cache';
import { authorizeVideoAdmin, revalidateVideoPlacements, videoApiError } from '@/lib/video/adminApi';
import { VIDEO_PLACEMENTS, type VideoPlacement } from '@/lib/video/videoTypes';
import { restoreVideoAsset } from '@/services/videoLifecycleService';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    const body = await request.json() as { placement?: unknown };
    if (typeof body.placement !== 'string' || !VIDEO_PLACEMENTS.includes(body.placement as VideoPlacement)) {
      return Response.json({ error: 'Select a valid video placement.' }, { status: 400 });
    }
    const { assetId } = await context.params;
    const result = await restoreVideoAsset(assetId, body.placement as VideoPlacement, authorization.user.email);
    for (const path of revalidateVideoPlacements()) revalidatePath(path);
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return videoApiError(error);
  }
}
