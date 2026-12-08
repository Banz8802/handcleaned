import { authorizeVideoAdmin, videoApiError } from '@/lib/video/adminApi';
import {
  approveVideoReconciliationCandidate,
  requestVideoReconciliationDeletion,
  verifyVideoReconciliationCandidate,
} from '@/services/videoLifecycleService';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ candidateId: string }> }
) {
  const authorization = await authorizeVideoAdmin(request);
  if (authorization.error) return authorization.error;

  try {
    const { candidateId } = await context.params;
    const body = await request.json() as { action?: unknown };
    if (!['verify', 'approve', 'delete'].includes(String(body.action))) {
      return Response.json({ error: 'Select a valid reconciliation action.' }, { status: 400 });
    }

    const actor = authorization.user.email;
    if (body.action === 'verify') {
      await verifyVideoReconciliationCandidate(candidateId, actor);
    } else if (body.action === 'approve') {
      await approveVideoReconciliationCandidate(candidateId, actor);
    } else {
      const result = await requestVideoReconciliationDeletion(candidateId, actor);
      return Response.json(result, { status: 202, headers: { 'Cache-Control': 'private, no-store' } });
    }
    return Response.json({ success: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return videoApiError(error);
  }
}
