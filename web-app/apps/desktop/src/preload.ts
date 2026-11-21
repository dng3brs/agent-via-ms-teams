import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("expenseDesktop",{
 getRequest: ():Promise<string> => ipcRenderer.invoke("get-request"),
 completeLogin: (id:string):Promise<{success:boolean;error?:string}> => ipcRenderer.invoke("complete-login",id),
 onRequest: (callback:(id:string)=>void) => { ipcRenderer.on("login-request",(_event,id:string)=>callback(id)); }
});
