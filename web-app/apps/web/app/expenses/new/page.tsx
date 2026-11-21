import { requireAuth } from "@/lib/auth";
import ExpenseForm from "./form";
export default async function NewExpense() {await requireAuth();return <><div className="page-heading"><div><span className="eyebrow">NEW EXPENSE</span><h1>経費を登録</h1><p className="muted">レシートと経費情報を入力してください。すべて必須項目です。</p></div></div><ExpenseForm/></>;}
