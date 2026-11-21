"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
export default function Login() {
 const router=useRouter(); const [requestId,setRequestId]=useState(""); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 useEffect(()=>{if (!requestId) return; let disposed=false; let timer:ReturnType<typeof setTimeout>;
 const poll=async()=>{try {const response=await fetch(`/api/auth/status?requestId=${requestId}`,{cache:"no-store"}); const data=await response.json(); if(disposed)return;
 if(!response.ok){setError("ログイン要求が無効になりました。もう一度お試しください。");setRequestId("");return;}
 if(data.status==="completed"){router.replace("/expenses");router.refresh();return;}
 }catch{if(!disposed)setError("サーバーに接続できません。接続を確認してください。");} if(!disposed)timer=setTimeout(poll,1000);}; timer=setTimeout(poll,1000);return()=>{disposed=true;clearTimeout(timer);};},[requestId,router]);
 async function start(){setBusy(true);setError("");try{const response=await fetch("/api/auth/request",{method:"POST"});if(!response.ok)throw Error();const data=await response.json();setRequestId(data.requestId);window.location.href=`expense-cua://login?requestId=${data.requestId}`;}catch{setError("ログイン要求を作成できませんでした。もう一度お試しください。");}finally{setBusy(false);}}
 return <section className="login-card"><span className="eyebrow">DESKTOP AUTHENTICATION</span><h1>経費登録システム</h1><p className="lead">このシステムを利用するには<br/>デスクトップアプリでログインしてください。</p><ol className="steps"><li>デスクトップアプリを開く</li><li>アプリの「ログイン」をクリック</li><li>この画面で経費登録を開始</li></ol><button className="primary wide" onClick={start} disabled={busy}>{busy?"起動しています…":"デスクトップアプリでログイン"}</button>{requestId&&<div className="notice" role="status"><strong>デスクトップアプリでのログインを待っています</strong><p>アプリの「ログイン」ボタンをクリックすると、自動で経費一覧に移動します。</p><a href={`expense-cua://login?requestId=${requestId}`}>デスクトップアプリをもう一度開く</a></div>}{error&&<p className="error" role="alert">{error}</p>}</section>;
}
