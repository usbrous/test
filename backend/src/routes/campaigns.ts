import { Router } from "express";
import sanitizeHtml from "sanitize-html";
import { prisma } from "../lib/prisma";
import { enqueueEmails } from "../lib/queue";

export const campaignRouter = Router();

// List campaigns
campaignRouter.get("/", async (_req, res) => {
  const campaigns = await prisma.campaign.findMany({ orderBy: { createdAt: "desc" } });
  res.json(campaigns);
});

// Create campaign and queue emails
campaignRouter.post("/", async (req, res) => {
  try {
    const { name, sender, subject, body, uploadId } = req.body;
    if (!name || !sender || !subject || !body || !uploadId) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const recipients = await prisma.recipient.findMany({ where: { uploadId } });
    if (recipients.length === 0) return res.status(400).json({ error: "No recipients for upload" });

    const campaign = await prisma.campaign.create({
      data: {
        name,
        sender,
        subject,
        body: sanitizeHtml(body),
        status: "QUEUED",
        totalRecipients: recipients.length,
        uploadId,
      },
    });

    await enqueueEmails(campaign.id, recipients.map((r) => r.id));
    res.json(campaign);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});
