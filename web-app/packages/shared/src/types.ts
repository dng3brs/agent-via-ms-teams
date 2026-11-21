export type Expense = { id: string; receiptFileName: string; receiptPath: string; date: string; debitAccount: string; creditAccount: string; amount: number; description: string; createdAt: string };
export type LoginRequest = { requestId: string; status: "pending" | "completed"; createdAt: string };
export const debitAccounts = ["旅費交通費", "会議費", "消耗品費", "通信費", "接待交際費", "雑費"] as const;
export const creditAccounts = ["現金", "普通預金", "未払金", "クレジットカード"] as const;
export type Fields = "receipt" | "date" | "debitAccount" | "creditAccount" | "amount" | "description";
export type FieldErrors = Partial<Record<Fields, string>>;
export function validateExpense(data: FormData): FieldErrors {
 const errors: FieldErrors = {}; const file = data.get("receipt");
 if (!(file instanceof File) || !file.size) errors.receipt = "レシート画像を選択してください";
 else if (!["image/jpeg", "image/png"].includes(file.type)) errors.receipt = "JPEGまたはPNG画像を選択してください";
 else if (file.size > 10 * 1024 * 1024) errors.receipt = "レシート画像は10MB以内で選択してください";
 const date = String(data.get("date") ?? "");
 if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) errors.date = "日付を入力してください";
 if (!(debitAccounts as readonly string[]).includes(String(data.get("debitAccount")))) errors.debitAccount = "借方科目を選択してください";
 if (!(creditAccounts as readonly string[]).includes(String(data.get("creditAccount")))) errors.creditAccount = "貸方科目を選択してください";
 const amount = Number(data.get("amount")); if (!Number.isSafeInteger(amount) || amount < 1) errors.amount = "金額は1円以上で入力してください";
 if (!String(data.get("description") ?? "").trim()) errors.description = "摘要を入力してください";
 return errors;
}
