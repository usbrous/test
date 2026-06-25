import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bulk Email System",
  description: "Campaign management and bulk email sending",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav style={{ padding: "1rem", borderBottom: "1px solid #eee", display: "flex", gap: "1rem" }}>
          <a href="/">Dashboard</a>
          <a href="/upload">Upload CSV</a>
          <a href="/compose">Compose</a>
          <a href="/login" style={{ marginLeft: "auto" }}>Login</a>
        </nav>
        <main style={{ padding: "2rem" }}>{children}</main>
      </body>
    </html>
  );
}
