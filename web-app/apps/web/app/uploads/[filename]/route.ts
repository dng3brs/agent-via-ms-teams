import { readFile } from "node:fs/promises";
import path from "node:path";
import { authenticated } from "@/lib/auth";
import { uploadsDir } from "@/lib/store";
export async function GET(_req: Request, {params}: {params: Promise<{filename:string}>}) {
 if (!(await authenticated())) return new Response("Unauthorized",{status:401});
 const {filename}=await params; if (!/^[a-f0-9-]+\.(png|jpg)$/.test(filename)) return new Response("Not found",{status:404});
 try { const bytes=await readFile(path.join(uploadsDir,filename)); return new Response(bytes,{headers:{"Content-Type":filename.endsWith(".png")?"image/png":"image/jpeg","X-Content-Type-Options":"nosniff"}}); }
 catch(error) { if ((error as NodeJS.ErrnoException).code==="ENOENT") return new Response("Not found",{status:404}); throw error; }
}
