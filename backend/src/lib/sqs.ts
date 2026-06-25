import { SQSClient, SendMessageBatchCommand } from "@aws-sdk/client-sqs";

const sqs = new SQSClient({ region: process.env.AWS_REGION || "us-east-1" });

export async function enqueueEmails(campaignId: string, recipientIds: string[]) {
  const queueUrl = process.env.SQS_QUEUE_URL!;
  // Send in batches of 10 (SQS limit)
  for (let i = 0; i < recipientIds.length; i += 10) {
    const batch = recipientIds.slice(i, i + 10);
    await sqs.send(
      new SendMessageBatchCommand({
        QueueUrl: queueUrl,
        Entries: batch.map((rid, idx) => ({
          Id: `${idx}`,
          MessageBody: JSON.stringify({ campaignId, recipientId: rid }),
        })),
      })
    );
  }
}
