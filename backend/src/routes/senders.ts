import { Router } from "express";

export const senderRouter = Router();

// Local dev: return mock senders. In production, this would query SES ListIdentities.
senderRouter.get("/", async (_req, res) => {
  const senders = (process.env.SENDERS || "test@example.com").split(",");
  res.json({ senders });
});
