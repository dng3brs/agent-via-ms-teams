import { NextResponse } from "next/server";
import { updateStore, loginStore, type LoginRequests } from "@/lib/store";
export async function POST(req: Request) {
 let body; try { body = await req.json(); } catch { return NextResponse.json({success:false,error:"INVALID_REQUEST"},{status:400}); }
 const result = await updateStore<LoginRequests, number>(loginStore, {}, data => {
 const entry = typeof body?.requestId === "string" && Object.hasOwn(data, body.requestId) ? data[body.requestId] : undefined;
 if (!entry) return 404; if (Date.now()-Date.parse(entry.createdAt)>600000) return 410; entry.status="completed"; return 200;
 }); return NextResponse.json(result===200 ? {success:true} : {success:false,error:result===404?"REQUEST_NOT_FOUND":"REQUEST_EXPIRED"},{status:result});
}
