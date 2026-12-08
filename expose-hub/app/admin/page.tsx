import type { Metadata } from "next";
import AdminPanel from "@/components/AdminPanel";
import { isAdmin } from "@/lib/auth";
import { dbConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "অ্যাডমিন",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const loggedIn = await isAdmin().catch(() => false);
  return <AdminPanel loggedIn={loggedIn} demo={!dbConfigured} />;
}
