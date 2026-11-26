import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

const logger = new Logger('FirebaseAdmin');
let app: App | null | undefined; // undefined = not yet attempted, null = attempted and unavailable

/**
 * Lazily initializes the Admin SDK from the three service-account values in
 * .env. Returns null (never throws) when they're missing or malformed — a
 * misconfigured/absent Firebase project must not take the whole API down;
 * every caller in this file treats "no app" as "skip the push, keep going."
 */
function getApp(configService: ConfigService): App | null {
  if (app !== undefined) return app;

  const projectId = configService.get<string>('FIREBASE_PROJECT_ID');
  const clientEmail = configService.get<string>('FIREBASE_CLIENT_EMAIL');
  // .env stores literal `\n` escapes inside the quoted PEM block — real
  // newlines would break the .env file format, so they're unescaped here.
  const privateKey = configService
    .get<string>('FIREBASE_PRIVATE_KEY')
    ?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    logger.warn(
      'Firebase Admin credentials are not configured — push notifications are disabled (in-app notifications still work).',
    );
    app = null;
    return app;
  }

  try {
    app =
      getApps()[0] ??
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
      });
  } catch (error) {
    logger.error(
      'Failed to initialize Firebase Admin — push notifications are disabled.',
      error instanceof Error ? error.message : String(error),
    );
    app = null;
  }

  return app;
}

export type PushResult = {
  successCount: number;
  failureCount: number;
  deadTokens: string[];
};

/**
 * Best-effort push to registered FCM tokens.
 * Sends in chunks of at most 500 tokens (Firebase multicast limit), with retry & backoff.
 * Returns dead/expired tokens so caller can prune them automatically.
 */
export async function sendPushToTokens(
  configService: ConfigService,
  tokens: string[],
  notification: { title: string; body: string },
  data?: Record<string, string>,
): Promise<PushResult> {
  const resultSummary: PushResult = {
    successCount: 0,
    failureCount: 0,
    deadTokens: [],
  };

  const validTokens = Array.from(
    new Set(tokens.filter((t) => t && t.trim().length > 10)),
  );
  if (validTokens.length === 0) return resultSummary;

  const firebaseApp = getApp(configService);
  if (!firebaseApp) return resultSummary;

  const messaging = getMessaging(firebaseApp);
  const CHUNK_SIZE = 500;

  for (let i = 0; i < validTokens.length; i += CHUNK_SIZE) {
    const chunk = validTokens.slice(i, i + CHUNK_SIZE);
    let attempts = 0;
    const maxAttempts = 2;
    let success = false;

    while (attempts < maxAttempts && !success) {
      attempts++;
      try {
        const response = await (messaging as any).sendEachForMulticast({
          tokens: chunk,
          notification,
          data: data
            ? Object.fromEntries(
                Object.entries(data).map(([k, v]) => [k, String(v)]),
              )
            : undefined,
        });

        resultSummary.successCount += response.successCount;
        resultSummary.failureCount += response.failureCount;

        if (response.responses && Array.isArray(response.responses)) {
          response.responses.forEach((res: any, idx: number) => {
            if (!res.success && res.error) {
              const code = res.error.code || '';
              const msg = res.error.message || '';
              if (
                code.includes('registration-token-not-registered') ||
                code.includes('invalid-registration-token') ||
                code.includes('invalid-argument') ||
                msg.toLowerCase().includes('not registered')
              ) {
                resultSummary.deadTokens.push(chunk[idx]);
              }
            }
          });
        }

        if (response.failureCount > 0) {
          logger.warn(
            `${response.failureCount} of ${chunk.length} push token(s) failed in batch.`,
          );
        }
        success = true;
      } catch (error) {
        logger.error(
          `Batch push attempt ${attempts} failed.`,
          error instanceof Error ? error.message : String(error),
        );
        if (attempts < maxAttempts) {
          await new Promise((res) => setTimeout(res, 500 * attempts));
        } else {
          resultSummary.failureCount += chunk.length;
        }
      }
    }
  }

  return resultSummary;
}
