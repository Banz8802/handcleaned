import { CloudTasksClient } from '@google-cloud/tasks';

interface VideoTaskPayload {
  kind: 'process' | 'cleanup' | 'reconcile' | 'reconcile-delete';
  assetId?: string;
  jobId?: string;
  candidateId?: string;
}

let tasksClient: CloudTasksClient | null = null;

function getTaskConfiguration() {
  const queuePath = process.env.VIDEO_TASKS_QUEUE_PATH;
  const workerUrl = process.env.VIDEO_WORKER_URL;
  const serviceAccountEmail = process.env.VIDEO_TASKS_SERVICE_ACCOUNT_EMAIL;
  const credentialsJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const sharedSecret = process.env.VIDEO_WORKER_SHARED_SECRET;

  if (!queuePath || !workerUrl || !serviceAccountEmail || !credentialsJson || !sharedSecret) {
    throw new Error('Video processing queue is not configured.');
  }

  let credentials: { client_email?: string; private_key?: string };
  try {
    credentials = JSON.parse(credentialsJson);
  } catch {
    throw new Error('Google service-account configuration is not valid JSON.');
  }

  if (!credentials.client_email || !credentials.private_key) {
    throw new Error('Google service-account configuration is missing required fields.');
  }

  return { queuePath, workerUrl: workerUrl.replace(/\/+$/, ''), serviceAccountEmail, credentials, sharedSecret };
}

function getClient(credentials: { client_email?: string; private_key?: string }) {
  if (!tasksClient) {
    tasksClient = new CloudTasksClient({ credentials });
  }
  return tasksClient;
}

export async function enqueueVideoTask(payload: VideoTaskPayload): Promise<string> {
  const config = getTaskConfiguration();
  const client = getClient(config.credentials);
  const taskUrl = `${config.workerUrl}/${payload.kind === 'reconcile-delete' ? 'reconcile-delete' : payload.kind}`;
  const body = Buffer.from(JSON.stringify(payload)).toString('base64');
  const [task] = await client.createTask({
    parent: config.queuePath,
    task: {
      httpRequest: {
        httpMethod: 'POST',
        url: taskUrl,
        headers: {
          'Content-Type': 'application/json',
          'X-Video-Worker-Secret': config.sharedSecret,
        },
        body,
        oidcToken: {
          serviceAccountEmail: config.serviceAccountEmail,
          audience: config.workerUrl,
        },
      },
    },
  });

  if (!task.name) {
    throw new Error('Cloud Tasks did not return a task identifier.');
  }
  return task.name;
}
