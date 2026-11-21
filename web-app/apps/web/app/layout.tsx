import type { Metadata } from "next";
import Link from "next/link";
import { authenticated } from "@/lib/auth";
import { logout } from "./actions";
import "./globals.css";
export const metadata: Metadata = {title:"経費登録システム",description:"CUA動作確認用 経費登録モックアプリ"};
export default async function Layout({children}: {children:React.ReactNode}) {
 const loggedIn = await authenticated();
 return <html lang="ja"><body><header><Link href="/" className="brand"><span className="brand-mark">経</span>経費登録システム</Link><div className="header-actions"><span className="environment">CUA検証環境</span>{loggedIn&&<form action={logout}><button type="submit" className="secondary logout-button">ログアウト</button></form>}</div></header><main>{children}</main><footer>経費登録システム · ローカル検証用モック</footer></body></html>;
}
