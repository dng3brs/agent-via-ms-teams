import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export const sessionCookie = "expense-cua-session";
export async function authenticated() { return (await cookies()).get(sessionCookie)?.value === "authenticated"; }
export async function requireAuth() { if (!(await authenticated())) redirect("/login"); }
