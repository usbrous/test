import { Router } from "express";
import multer from "multer";
import { parse } from "csv-parse";
import { Readable } from "stream";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { prisma } from "../lib/prisma";

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.resolve(__dirname, "../../uploads");
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
export const uploadRouter = Router();

uploadRouter.post("/", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file provided" });

    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const records: Record<string, string>[] = [];
    const invalid: string[] = [];
    const parser = Readable.from(req.file.buffer).pipe(parse({ columns: true, trim: true }));

    for await (const record of parser) {
      if (!record.email) continue;
      if (!EMAIL_RE.test(record.email)) {
        invalid.push(record.email);
        continue;
      }
      records.push(record);
    }

    if (records.length === 0) return res.status(400).json({ error: "No valid email addresses found", invalid });

    const uploadRecord = await prisma.upload.create({
      data: {
        filename: req.file.originalname,
        rowCount: records.length,
        recipients: {
          create: records.map((r) => ({
            email: r.email,
            fields: r,
          })),
        },
      },
    });

    // Save file locally
    await mkdir(UPLOADS_DIR, { recursive: true });
    await writeFile(path.join(UPLOADS_DIR, `${uploadRecord.id}.csv`), req.file.buffer);

    res.json({ id: uploadRecord.id, rowCount: records.length, invalidCount: invalid.length, invalid: invalid.slice(0, 10) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});
