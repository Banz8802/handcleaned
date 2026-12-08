import { revalidatePath } from 'next/cache';
import { authorizeVideoAdmin, videoApiError } from '@/lib/video/adminApi';
import { createVideoUpload, getVideoLifecycleDashboard } from '@/services/videoLifecycleService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    return Response.json(await getVideoLifecycleDashboard(), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return videoApiError(error);
  }
}

export async function POST(request: Request) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    const body = await request.json() as { fileName?: unknown; mimeType?: unknown; size?: unknown };
    if (
      typeof body.fileName !== 'string' ||
      typeof body.mimeType !== 'string' ||
      typeof body.size !== 'number'
    ) {
      return Response.json({ error: 'File name, format, and size are required.' }, { status: 400 });
    }

    const result = await createVideoUpload(
      { fileName: body.fileName, mimeType: body.mimeType, size: body.size },
      authorization.user.email
    );
    revalidatePath('/admin/content');
    return Response.json(result, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return videoApiError(error);
  }
}
