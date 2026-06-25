"use client";
import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { api } from "@/lib/api";

const ReactQuill = dynamic(() => import("react-quill"), { ssr: false });
import "react-quill/dist/quill.snow.css";

export default function ComposePage() {
  const [senders, setSenders] = useState<string[]>([]);
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [uploadId, setUploadId] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    api.get("/api/senders").then((r) => setSenders(r.data.senders));
  }, []);

  const handleSend = async () => {
    setStatus("Creating campaign...");
    try {
      await api.post("/api/campaigns", { name, sender, subject, body, uploadId });
      setStatus("Campaign created and queued!");
    } catch (e: any) {
      setStatus(`Error: ${e.response?.data?.error || e.message}`);
    }
  };

  return (
    <div>
      <h1>Compose Campaign</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", maxWidth: 600 }}>
        <input placeholder="Campaign name" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Upload ID" value={uploadId} onChange={(e) => setUploadId(e.target.value)} />
        <select value={sender} onChange={(e) => setSender(e.target.value)}>
          <option value="">Select sender...</option>
          {senders.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <ReactQuill theme="snow" value={body} onChange={setBody} />
        <button onClick={handleSend}>Create & Send Campaign</button>
        {status && <p>{status}</p>}
      </div>
    </div>
  );
}
