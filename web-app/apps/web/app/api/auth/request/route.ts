import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { updateStore, loginStore, type LoginRequests } from "@/lib/store";
export async function POST() {
 const requestId = randomUUID(); const createdAt = new Date().toISOString();
 await updateStore<LoginRequests, void>(loginStore, {}, data => { for (const [key,value] of Object.entries(data)) if (Date.now()-Date.parse(value.createdAt)>600000) delete data[key]; data[requestId] = {requestId,status:"pending",createdAt}; });
 const response = NextResponse.json({requestId,status:"pending"});
 response.cookies.set("expense-cua-request", requestId, {httpOnly:true,sameSite:"lax",path:"/",maxAge:600}); return response;
}
