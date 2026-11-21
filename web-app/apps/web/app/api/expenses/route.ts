import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { validateExpense, type Expense } from "@expense/shared";
import { authenticated } from "@/lib/auth";
import { listExpenses, uploadsDir, updateStore } from "@/lib/store";
export async function GET() {
 if (!(await authenticated())) return NextResponse.json({error:"UNAUTHORIZED"},{status:401});
 return NextResponse.json({expenses:await listExpenses()},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req: Request) {
 if (!(await authenticated())) return NextResponse.json({error:"UNAUTHORIZED"},{status:401});
 let data: FormData; try { data=await req.formData(); } catch { return NextResponse.json({error:"INVALID_FORM"},{status:400}); }
 const errors=validateExpense(data); if (Object.keys(errors).length) return NextResponse.json({errors},{status:400});
 const file=data.get("receipt") as File; const bytes=Buffer.from(await file.arrayBuffer());
 const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])); const jpeg=bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
 if ((file.type==="image/png" && !png) || (file.type==="image/jpeg" && !jpeg)) return NextResponse.json({errors:{receipt:"JPEGまたはPNG画像を選択してください"}},{status:400});
 const id=randomUUID(); const filename=`${id}.${png?"png":"jpg"}`;
 const expense: Expense = {id,receiptFileName:path.basename(file.name),receiptPath:`/uploads/${filename}`,date:String(data.get("date")),debitAccount:String(data.get("debitAccount")),creditAccount:String(data.get("creditAccount")),amount:Number(data.get("amount")),description:String(data.get("description")).trim(),createdAt:new Date().toISOString()};
 await mkdir(uploadsDir,{recursive:true}); const target=path.join(uploadsDir,filename); await writeFile(target,bytes);
 try { await updateStore<Expense[],void>("expenses.json",[],items=>{items.push(expense);}); }
 catch(error) { await unlink(target); throw error; }
 return NextResponse.json({expense},{status:201});
}
