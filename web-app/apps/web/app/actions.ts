"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookie } from "@/lib/auth";

export async function logout() {
 const cookieStore = await cookies();
 cookieStore.delete(sessionCookie);
 cookieStore.delete("expense-cua-request");
 redirect("/login");
}
