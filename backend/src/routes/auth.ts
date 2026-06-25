import { Router } from "express";
import { generateToken } from "../lib/auth";

export const authRouter = Router();

// Simple login - in production, verify against a user database
authRouter.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  // MVP: single admin user from env
  if (email === process.env.ADMIN_EMAIL && password === process.env.ADMIN_PASSWORD) {
    return res.json({ token: generateToken(email) });
  }

  res.status(401).json({ error: "Invalid credentials" });
});
