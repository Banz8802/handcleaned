import { getAdminSession } from '@/services/adminAuthService';
import { isVideoLifecycleEnabled } from '@/services/videoLifecycleService';
import type { AdminUser } from '@/services/adminAuthService';

export async function authorizeVideoAdmin(
  request: Request
): Promise<{ error: Response; user?: never } | { error?: never; user: AdminUser }> {
  const origin = request.headers.get('origin');
  let originIsValid = true;
  try {
    originIsValid = !origin || new URL(origin).origin === new URL(request.url).origin;
  } catch {
    originIsValid = false;
  }
  if (!originIsValid) {
    return { error: Response.json({ error: 'Cross-origin request rejected.' }, { status: 403 }) };
  }

  const session = await getAdminSession();
  if (!session.authenticated || !session.user) {
    return { error: Response.json({ error: 'Unauthorized. Please log in.' }, { status: 401 }) };
  }
  if (!isVideoLifecycleEnabled()) {
    return { error: Response.json({ error: 'Video lifecycle is not enabled on this deployment.' }, { status: 503 }) };
  }
  return { user: session.user };
}

export function videoApiError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Video operation failed.';
  const status = /not available|not eligible|not restorable|already active|must finish|not waiting|processing is already|exceeds the maximum|Accepted video|extension does not match|valid file size|only a validated|recovery period|files are required|files have already|MIME type does not match|unsupported video placement|select a valid video placement/i.test(message)
    ? 400
    : /not configured|not installed|missing required|not valid JSON/i.test(message)
      ? 503
      : 500;
  console.error('[video-lifecycle]', message);
  return Response.json({ error: message }, { status });
}

export function revalidateVideoPlacements() {
  return [
    '/',
    '/about-us',
    '/residential-cleaning',
    '/airbnb-cleaning',
    '/commercial-cleaning',
    '/admin/content',
  ];
}
