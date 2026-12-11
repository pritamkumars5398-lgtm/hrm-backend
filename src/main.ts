import { ValidationPipe, Logger, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { json } from 'express';
import { AppModule } from './app.module';

const logger = new Logger('Bootstrap');

/**
 * If MONGO_URI points to localhost (the dev default), automatically spin up an
 * embedded MongoDB via mongodb-memory-server so the app works out-of-the-box
 * with no external MongoDB installation required.
 *
 * The URI env-var is overwritten BEFORE NestFactory.create so Prisma reads the
 * correct connection string at initialisation time.
 *
 * Atlas / production URIs (mongodb+srv://) are passed through unchanged.
 */
async function ensureMongoDB(): Promise<void> {
  if (process.env.EMBEDDED_MONGO_RUNNING === 'true') {
    logger.log('Embedded MongoDB is already running (started by runner).');
    return;
  }

  const uri = process.env.MONGO_URI ?? '';
  const isLocalhost =
    uri.includes('localhost') || uri.includes('127.0.0.1') || uri === '';
  const isAtlas = uri.startsWith('mongodb+srv://');

  if (isLocalhost && !isAtlas) {
    logger.log(
      'MONGO_URI points to localhost — starting embedded MongoDB (mongodb-memory-server)…',
    );
    try {
      // Dynamic import so production bundles never include the dev package.
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const mongod = await MongoMemoryServer.create({
        instance: { dbName: 'keystone', launchTimeout: 60000 },
      });
      const baseUri = mongod.getUri();
      const embeddedUri = baseUri.endsWith('/')
        ? `${baseUri}keystone?directConnection=true`
        : `${baseUri}/keystone?directConnection=true`;
      process.env.MONGO_URI = embeddedUri;
      process.env.DATABASE_URL = embeddedUri;
      logger.log(`Embedded MongoDB ready at ${embeddedUri}`);

      // Seed initial demo data into the embedded instance natively
      try {
        const { MongoClient } = await import('mongodb');
        const client = await MongoClient.connect(embeddedUri);
        const db = client.db('keystone');
        const DEMO_HASH =
          '$2b$10$S/JdXTN6BjYEEZaW0FBE5OXgZZ/LGyayrkC6fTZN28BhqIXAXAriC';

        await (db.collection('User') as any).deleteMany({});
        await (db.collection('User') as any).insertMany([
          {
            _id: 'usr-1',
            id: 'usr-1',
            email: 'hr@demo.com',
            passwordHash: DEMO_HASH,
            requiresPasswordReset: false,
            name: 'HR Manager',
            avatarInitials: 'HR',
            fcmTokens: [],
            createdAt: new Date(),
          },
          {
            _id: 'usr-2',
            id: 'usr-2',
            email: 'owner@demo.com',
            passwordHash: DEMO_HASH,
            requiresPasswordReset: false,
            name: 'Owner User',
            avatarInitials: 'OU',
            fcmTokens: [],
            createdAt: new Date(),
          },
          {
            _id: 'usr-3',
            id: 'usr-3',
            email: 'manager@demo.com',
            passwordHash: DEMO_HASH,
            requiresPasswordReset: false,
            name: 'Line Manager',
            avatarInitials: 'LM',
            fcmTokens: [],
            createdAt: new Date(),
          },
          {
            _id: 'usr-4',
            id: 'usr-4',
            email: 'employee@demo.com',
            passwordHash: DEMO_HASH,
            requiresPasswordReset: false,
            name: 'Amit Patel',
            avatarInitials: 'AP',
            fcmTokens: [],
            createdAt: new Date(),
          },
        ]);

        await (db.collection('Organization') as any).updateOne(
          { _id: 'org-alderway' },
          {
            $set: {
              id: 'org-alderway',
              name: 'Alderway Technologies',
              address: '123 Tech Park',
              industry: 'Software',
              ownerId: 'usr-2',
              officeName: 'Alderway HQ',
              geofenceEnabled: false,
              geofenceRadiusMeters: 250,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );

        await (db.collection('Membership') as any).deleteMany({});
        await (db.collection('Membership') as any).insertMany([
          {
            _id: 'mem-1',
            id: 'mem-1',
            userId: 'usr-1',
            organizationId: 'org-alderway',
            jobTitle: 'HR Manager',
            permissions: [
              'employees.*',
              'attendance.*',
              'leave.*',
              'documents.*',
              'reports.view',
              'team.invite',
              'team.view',
              'payroll.*',
              'compliance.*',
            ],
            createdAt: new Date(),
          },
          {
            _id: 'mem-2',
            id: 'mem-2',
            userId: 'usr-2',
            organizationId: 'org-alderway',
            jobTitle: 'Founder & CEO',
            permissions: ['*'],
            createdAt: new Date(),
          },
          {
            _id: 'mem-3',
            id: 'mem-3',
            userId: 'usr-3',
            organizationId: 'org-alderway',
            jobTitle: 'Engineering Lead',
            permissions: [
              'attendance.view',
              'leave.approve',
              'performance.view',
              'documents.view',
            ],
            createdAt: new Date(),
          },
          {
            _id: 'mem-4',
            id: 'mem-4',
            userId: 'usr-4',
            organizationId: 'org-alderway',
            jobTitle: 'Software Engineer',
            permissions: [
              'attendance.view',
              'leave.view',
              'documents.view',
              'timesheets.view',
              'helpdesk.view',
            ],
            createdAt: new Date(),
          },
        ]);

        await (db.collection('Employee') as any).updateOne(
          { _id: 'emp-4' },
          {
            $set: {
              id: 'emp-4',
              userId: 'usr-4',
              organizationId: 'org-alderway',
              employeeId: 'EMP-004',
              firstName: 'Amit',
              lastName: 'Patel',
              jobTitle: 'Software Engineer',
              department: 'Engineering',
              startDate: new Date('2023-03-15T00:00:00.000Z'),
              employmentType: 'FULL_TIME',
              workLocation: 'Andheri East, Mumbai',
              contactNumber: '+91 98201 44510',
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );
        logger.log(
          'Embedded MongoDB pre-seeded with demo accounts successfully.',
        );
        await client.close();
      } catch (seedErr) {
        logger.warn(
          'Failed to pre-seed embedded MongoDB: ' +
            (seedErr instanceof Error ? seedErr.message : String(seedErr)),
        );
      }
    } catch (err) {
      logger.warn(
        'Could not start embedded MongoDB: ' +
          (err instanceof Error ? err.message : String(err)) +
          '. Falling back to original MONGO_URI.',
      );
    }
  }
}

import net from 'net';

function checkPortInUse(port: number): Promise<boolean> {
  const check = (host: string): Promise<boolean> => {
    return new Promise((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(200);
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
      socket.connect(port, host);
    });
  };

  return Promise.all([check('127.0.0.1'), check('::1')]).then(
    ([res1, res2]) => res1 || res2,
  );
}

async function isKeystoneBackendRunning(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { name?: string };
    return data?.name === 'Keystone API';
  } catch {
    return false;
  }
}

function configureApp(app: INestApplication): void {
  app.use(json({ limit: '5mb' }));
  app.use(cookieParser());

  // The auth cookie is httpOnly, so the browser only sends it when the frontend
  // asks with credentials — which requires an explicit origin, never a wildcard.
  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      if (
        !origin ||
        origins.includes(origin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    exposedHeaders: ['X-Auth-Token'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}

let cachedHandler: ((req: unknown, res: unknown) => void) | null = null;
let initPromise: Promise<(req: unknown, res: unknown) => void> | null = null;

async function getServerlessHandler(): Promise<
  (req: unknown, res: unknown) => void
> {
  if (cachedHandler) return cachedHandler;
  if (!initPromise) {
    initPromise = (async () => {
      const app = await NestFactory.create(AppModule, {
        logger: ['log', 'warn', 'error'],
      });
      configureApp(app);
      await app.init();
      const expressApp = app.getHttpAdapter().getInstance() as (
        req: unknown,
        res: unknown,
      ) => void;
      cachedHandler = expressApp;
      return expressApp;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export default async function handler(req: unknown, res: unknown) {
  const server = await getServerlessHandler();
  return server(req, res);
}

async function bootstrap() {
  const port = Number(process.env.PORT ?? 3000);
  if (!process.env.VERCEL) {
    const inUse = await checkPortInUse(port);
    if (inUse) {
      const isKeystone = await isKeystoneBackendRunning(port);
      if (isKeystone) {
        console.log(
          `\n================================================================`,
        );
        console.log(
          ` SUCCESS: Backend server is ALREADY active on http://localhost:${port}`,
        );
        console.log(
          ` (No second terminal needed. You can close this terminal window).`,
        );
        console.log(
          `================================================================\n`,
        );
        process.exit(0);
      }

      console.error(
        `\nERROR: Port ${port} is already in use by another process (not Keystone API). Stop that process or set a different PORT in .env.\n`,
      );
      process.exit(1);
    }

    // Must happen before NestFactory.create / Prisma client initialisation.
    await ensureMongoDB();
  }

  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'warn', 'error'],
  });

  if (!process.env.VERCEL) {
    // Enable graceful shutdown hooks to cleanly disconnect Prisma/MongoDB on SIGTERM/SIGINT
    app.enableShutdownHooks();
  }

  configureApp(app);

  try {
    await app.listen(port);
  } catch (err: any) {
    if (err?.code === 'EADDRINUSE') {
      console.log(
        `\n================================================================`,
      );
      console.log(
        ` SUCCESS: Backend server is ALREADY active on http://localhost:${port}`,
      );
      console.log(
        ` (No second terminal needed. You can close this terminal window).`,
      );
      console.log(
        `================================================================\n`,
      );
      process.exit(0);
    }
    throw err;
  }
}

if (!process.env.VERCEL) {
  void bootstrap();
}
