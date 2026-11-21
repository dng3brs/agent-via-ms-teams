import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { listExpenses } from "@/lib/store";
export default async function Expenses() {
 await requireAuth(); const expenses=await listExpenses();
 return <><div className="page-heading"><div><span className="eyebrow">EXPENSES</span><h1>経費一覧</h1><p className="muted">登録した経費とレシートを確認できます。</p></div><Link className="primary" href="/expenses/new">新規登録</Link></div><section className="panel"><div className="panel-heading"><h2>登録済み経費</h2><span className="count">{expenses.length}件</span></div><div className="table-wrap"><table><thead><tr><th>日付</th><th>借方科目</th><th>貸方科目</th><th className="amount">金額</th><th>摘要</th><th>レシート</th></tr></thead><tbody>{expenses.map(e=><tr key={e.id}><td className="nowrap">{e.date}</td><td className="nowrap">{e.debitAccount}</td><td className="nowrap">{e.creditAccount}</td><td className="amount nowrap">{e.amount.toLocaleString("ja-JP")}円</td><td className="description">{e.description}</td><td><a className="receipt-link" href={e.receiptPath} target="_blank" rel="noreferrer">レシートを表示</a></td></tr>)}</tbody></table></div>{!expenses.length&&<div className="empty"><div className="empty-symbol">¥</div><h3>経費はまだ登録されていません</h3><p className="muted">「新規登録」から最初の経費を登録してください。</p></div>}</section></>;
}
