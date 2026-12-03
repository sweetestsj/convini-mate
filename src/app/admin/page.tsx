import type { Metadata } from "next";
import { AdminConsoleClient } from "@/components/admin/AdminConsoleClient";

export const metadata: Metadata = {
  title: "convini-mate · Operator Console",
  description: "Admin audit log, Context Database manager, JSONL export, and offline Agent Swarm pipeline",
};

export default function AdminPage() {
  return <AdminConsoleClient />;
}
