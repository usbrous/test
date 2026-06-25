import { Queue } from "bullmq";

const connection = { host: process.env.REDIS_HOST || "localhost", port: Number(process.env.REDIS_PORT) || 6379 };

export const emailQueue = new Queue("email-jobs", { connection });

export async function enqueueEmails(campaignId: string, recipientIds: string[]) {
  const jobs = recipientIds.map((recipientId) => ({
    name: "send-email",
    data: { campaignId, recipientId },
  }));
  await emailQueue.addBulk(jobs);
}
