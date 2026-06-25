import 'dotenv/config';
import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

const prisma = new PrismaClient();
const ses = new SESClient({ region: process.env.AWS_REGION || 'us-east-1' });
const connection = { host: process.env.REDIS_HOST || 'localhost', port: Number(process.env.REDIS_PORT) || 6379 };
const MAX_RETRIES = 3;
const USE_SES = process.env.NODE_ENV === 'production';

async function sendEmail(campaignId: string, recipientId: string) {
  const campaign = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
  const recipient = await prisma.recipient.findUniqueOrThrow({ where: { id: recipientId } });

  if (campaign.status === 'QUEUED') {
    await prisma.campaign.update({ where: { id: campaignId }, data: { status: 'PROCESSING' } });
  }

  // Idempotency check
  const existing = await prisma.sendLog.findUnique({
    where: { campaignId_recipientId: { campaignId, recipientId } },
  });
  if (existing?.status === 'SENT') return;

  const attempts = (existing?.attempts || 0) + 1;

  try {
    if (USE_SES) {
      await ses.send(new SendEmailCommand({
        Source: campaign.sender,
        Destination: { ToAddresses: [recipient.email] },
        Message: {
          Subject: { Data: campaign.subject },
          Body: { Html: { Data: campaign.body } },
        },
      }));
    } else {
      console.log(`[DEV SEND] To: ${recipient.email} | Subject: ${campaign.subject}`);
    }

    await prisma.sendLog.upsert({
      where: { campaignId_recipientId: { campaignId, recipientId } },
      create: { campaignId, recipientId, status: 'SENT', attempts },
      update: { status: 'SENT', attempts },
    });
    await prisma.campaign.update({ where: { id: campaignId }, data: { sentCount: { increment: 1 } } });
  } catch (err: any) {
    const status = attempts >= MAX_RETRIES ? 'FAILED' : 'RETRY';
    await prisma.sendLog.upsert({
      where: { campaignId_recipientId: { campaignId, recipientId } },
      create: { campaignId, recipientId, status, attempts, error: err.message },
      update: { status, attempts, error: err.message },
    });
    if (status === 'FAILED') {
      await prisma.campaign.update({ where: { id: campaignId }, data: { failedCount: { increment: 1 } } });
    } else {
      throw err; // BullMQ will retry
    }
  }

  // Check if campaign is complete
  const updated = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
  if (updated.sentCount + updated.failedCount >= updated.totalRecipients) {
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: updated.failedCount === updated.totalRecipients ? 'FAILED' : 'COMPLETED' },
    });
  }
}

const worker = new Worker(
  'email-jobs',
  async (job) => { await sendEmail(job.data.campaignId, job.data.recipientId); },
  { connection, concurrency: 5 }
);

worker.on('ready', () => console.log('Worker ready, processing email jobs...'));
worker.on('failed', (job, err) => console.error(`Job ${job?.id} failed:`, err.message));

// Graceful shutdown
const shutdown = async () => {
  console.log('Worker shutting down...');
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
