"use client";
import { useState } from "react";
import { api } from "@/lib/api";

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");

  const handleUpload = async () => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setStatus("Uploading...");
    try {
      const res = await api.post("/api/upload", form);
      setStatus(`Uploaded! ${res.data.rowCount} recipients parsed.`);
    } catch (e: any) {
      setStatus(`Error: ${e.response?.data?.error || e.message}`);
    }
  };

  return (
    <div>
      <h1>Upload Recipients CSV</h1>
      <p>CSV must include an <code>email</code> column.</p>
      <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      <button onClick={handleUpload} disabled={!file}>Upload</button>
      {status && <p>{status}</p>}
    </div>
  );
}
