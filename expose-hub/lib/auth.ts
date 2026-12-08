import crypto from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "expose_admin";

function adminPassword() {
  return process.env.ADMIN_PASSWORD ?? "expose2026";
}

export function sessionToken() {
  return crypto
    .createHmac("sha256", `${adminPassword()}::expose-hub-session`)
    .update("admin")
    .digest("hex");
}

export function passwordMatches(candidate: string) {
  const a = Buffer.from(candidate ?? "");
  const b = Buffer.from(adminPassword());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function isAdmin() {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value === sessionToken();
}

/** Cookie options shared by the login/logout routes. */
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};
