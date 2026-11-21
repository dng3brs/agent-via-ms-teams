import { app, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import { createServer } from "node:http";
let window: BrowserWindow | null = null;
let requestId = "";
const origin = process.env.WEB_APP_URL || "http://localhost:3000";
function receive(url: string) {
 try { const parsed=new URL(url); const id=parsed.searchParams.get("requestId");
 if(parsed.protocol!=="expense-cua:" || parsed.hostname!=="login" || !id || !/^[a-f0-9-]{36}$/i.test(id)) return;
 requestId=id; if(window){if(window.isMinimized())window.restore();window.show();window.focus();window.webContents.send("login-request",id);}
 } catch { /* Ignore invalid protocol URLs. */ }
}
app.on("open-url",(event,url)=>{event.preventDefault();receive(url);});
if(!app.requestSingleInstanceLock()){app.quit();} else {
 app.on("second-instance",(_event,argv)=>{const url=argv.find(arg=>arg.startsWith("expense-cua://"));if(url)receive(url);else window?.focus();});
 const initial=process.argv.find(arg=>arg.startsWith("expense-cua://"));if(initial)receive(initial);
 app.whenReady().then(()=>{
 if(process.defaultApp){app.setAsDefaultProtocolClient("expense-cua",process.execPath,[path.resolve(process.argv[1])]);}else{app.setAsDefaultProtocolClient("expense-cua");}
 window=new BrowserWindow({width:560,height:500,resizable:false,title:"経費システム ログイン",webPreferences:{preload:path.join(__dirname,"preload.js"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 window.setMenuBarVisibility(false);window.loadFile(path.join(__dirname,"renderer","index.html"));
 window.on("closed",()=>{window=null;});
 ipcMain.handle("get-request",()=>requestId);
 ipcMain.handle("complete-login",async(_event,id:unknown)=>{
 if(typeof id!=="string" || !id || id!==requestId)return {success:false,error:"Webアプリからログインを開始してください。"};
 try {const response=await fetch(`${origin}/api/auth/complete`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:id}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)return {success:false,error:response.status===404 || response.status===410?"ログイン要求が無効です。Webアプリからやり直してください。":"ログインできませんでした。もう一度お試しください。"};
 return {success:true};}catch{return {success:false,error:"Webサーバーに接続できません。起動を確認してください。"};}
 });
 // Development-only bridge: explicitly requested; it only delivers the request and never approves it.
 if(process.env.DESKTOP_DEV_BRIDGE === "1") {
 const server=createServer((req,res)=>{const parsed=new URL(req.url||"/","http://127.0.0.1");if(req.method!=="GET"||parsed.pathname!=="/login"){res.writeHead(404).end();return;}receive(`expense-cua://login?requestId=${encodeURIComponent(parsed.searchParams.get("requestId")||"")}`);res.writeHead(200,{"Content-Type":"text/plain; charset=utf-8"}).end("デスクトップアプリのログインボタンをクリックしてください。");});
 server.on("error",error=>console.error("Development bridge:",error.message));server.listen(3001,"127.0.0.1");app.on("before-quit",()=>server.close());
 }
 });
 app.on("window-all-closed",()=>app.quit());
}
