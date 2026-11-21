interface Window { expenseDesktop: { getRequest():Promise<string>; completeLogin(id:string):Promise<{success:boolean;error?:string}>; onRequest(callback:(id:string)=>void):void } }
const button=document.getElementById("login") as HTMLButtonElement;
const statusLabel=document.getElementById("status")!;
const errorLabel=document.getElementById("error")!;
let current=""; let version=0;
function receive(id:string){version++;current=id;button.disabled=!id;button.hidden=false;button.textContent="ログイン";statusLabel.textContent=id?"Webアプリからログイン要求があります。":"Webアプリからログインを開始してください。";errorLabel.textContent="";}
window.expenseDesktop.onRequest(receive);
const initialVersion=version;window.expenseDesktop.getRequest().then(id=>{if(version===initialVersion)receive(id);});
button.addEventListener("click",async(event)=>{
 // Require a pointer click rather than keyboard activation.
 if(event.detail===0 || !current)return;
 const submitted=current;const submittedVersion=version;button.disabled=true;errorLabel.textContent="";
 const result=await window.expenseDesktop.completeLogin(submitted);if(version!==submittedVersion)return;
 if(result.success){statusLabel.textContent="ログインしました。Webアプリに戻ってください。";button.hidden=true;}
 else{errorLabel.textContent=result.error||"ログインできませんでした。";button.disabled=false;}
});
