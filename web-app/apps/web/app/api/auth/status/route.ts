import { NextRequest, NextResponse } from "next/server";
import { readStore, loginStore, type LoginRequests } from "@/lib/store";
import { sessionCookie } from "@/lib/auth";
export async function GET(req: NextRequest) {
 const id = req.nextUrl.searchParams.get("requestId"); const entry = id ? (await readStore<LoginRequests>(loginStore, {}))[id] : undefined;
 if (!entry || req.cookies.get("expense-cua-request")?.value !== id) return NextResponse.json({error:"REQUEST_NOT_FOUND"},{status:404});
 if (Date.now()-Date.parse(entry.createdAt)>600000) return NextResponse.json({error:"REQUEST_EXPIRED"},{status:410});
 const response = NextResponse.json({status:entry.status},{headers:{"Cache-Control":"no-store"}});
 if (entry.status === "completed") response.cookies.set(sessionCookie,"authenticated",{httpOnly:true,sameSite:"lax",path:"/",maxAge:86400});
 return response;
}
