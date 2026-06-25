import { Router, Request, Response } from 'express';
import express from 'express';
import { prisma } from '../lib/prisma';

export const webhookRouter = Router();

// SES events via SNS HTTP endpoint
webhookRouter.post('/ses', express.text({ type: '*/*' }), async (req: Request, res: Response) => {
  try {
    const payload = JSON.parse(req.body);

    // Handle SNS subscription confirmation
    if (payload.Type === 'SubscriptionConfirmation') {
      console.log('SNS SubscribeURL:', payload.SubscribeURL);
      return res.sendStatus(200);
    }

    if (payload.Type !== 'Notification') return res.sendStatus(200);

    const message = JSON.parse(payload.Message);
    const eventType = message.eventType || message.notificationType?.toLowerCase();
    const messageId = message.mail?.messageId;
    if (!messageId || !eventType) return res.sendStatus(200);

    const sendLog = await prisma.sendLog.findFirst({ where: { id: messageId } });
    if (!sendLog) return res.sendStatus(200);

    await prisma.sesEvent.create({
      data: { campaignId: sendLog.campaignId, messageId, eventType, payload: message },
    });

    if (eventType === 'Bounce' || eventType === 'bounce') {
      await prisma.campaign.update({ where: { id: sendLog.campaignId }, data: { failedCount: { increment: 1 } } });
    }

    res.sendStatus(200);
  } catch (e: any) {
    console.error('Webhook error:', e.message);
    res.sendStatus(500);
  }
});
