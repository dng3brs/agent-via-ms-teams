import { test, expect } from "@playwright/test";
import path from "node:path";
test("ログイン、入力エラー、登録、レシート参照",async({page,context})=>{
 await page.goto("/expenses/new");await expect(page).toHaveURL(/\/login$/);
 await page.getByRole("button",{name:"デスクトップアプリでログイン"}).click();
 await expect(page.getByRole("status")).toBeVisible();
 const cookie=(await context.cookies()).find(c=>c.name==="expense-cua-request")!;
 for (const id of ["invalid", "__proto__", "constructor"]) expect((await context.request.post("/api/auth/complete",{data:{requestId:id}})).status()).toBe(404);
 await expect(page).toHaveURL(/\/login$/);
 expect((await context.request.post("/api/auth/complete",{data:{requestId:cookie.value}})).ok()).toBeTruthy();
 await expect(page).toHaveURL(/\/expenses$/);
 await page.getByRole("link",{name:"新規登録"}).click();
 await page.getByRole("button",{name:"登録",exact:true}).click();
 for(const message of ["レシート画像を選択してください","日付を入力してください","借方科目を選択してください","貸方科目を選択してください","金額は1円以上で入力してください","摘要を入力してください"])await expect(page.getByText(message,{exact:true})).toBeVisible();
 await page.locator('#receipt').setInputFiles(path.resolve('test-data/receipts/receipt-sample.png'));
 await page.locator('#date').fill('2026-10-01');await page.locator('#debitAccount').selectOption('会議費');await page.locator('#creditAccount').selectOption('現金');
 await page.locator('#amount').fill('0');await page.locator('#description').fill('顧客との打ち合わせ');await page.getByRole('button',{name:'登録',exact:true}).click();await expect(page.getByText('金額は1円以上で入力してください')).toBeVisible();
 await page.locator('#amount').fill('3500');await page.getByRole('button',{name:'登録',exact:true}).click();await expect(page).toHaveURL(/\/expenses$/);
 const row=page.locator('tbody tr').first();for(const text of ['2026-10-01','会議費','現金','3,500円','顧客との打ち合わせ'])await expect(row).toContainText(text);
 const receipt=await row.getByRole('link').getAttribute('href');const image=await context.request.get(receipt!);expect(image.status()).toBe(200);expect(image.headers()['content-type']).toBe('image/png');
 await page.screenshot({path:'test-results/expenses.png',fullPage:true});
});
test('未ログインAPIと不正ファイル・日付を拒否',async({request})=>{
 expect((await request.get('/api/expenses')).status()).toBe(401);
 const login=await request.post('/api/auth/request');const {requestId}=await login.json();await request.post('/api/auth/complete',{data:{requestId}});await request.get(`/api/auth/status?requestId=${requestId}`);
 const response=await request.post('/api/expenses',{multipart:{receipt:{name:'fake.png',mimeType:'image/png',buffer:Buffer.from('invalid')},date:'2026-02-30',debitAccount:'unknown',creditAccount:'現金',amount:'1.5',description:' '}});
 expect(response.status()).toBe(400);const {errors}=await response.json();expect(errors.date).toBeTruthy();expect(errors.debitAccount).toBeTruthy();expect(errors.amount).toBeTruthy();expect(errors.description).toBeTruthy();
 const fake=await request.post('/api/expenses',{multipart:{receipt:{name:'fake.png',mimeType:'image/png',buffer:Buffer.from('invalid')},date:'2026-10-01',debitAccount:'会議費',creditAccount:'現金',amount:'1',description:'test'}});expect(fake.status()).toBe(400);expect((await fake.json()).errors.receipt).toBeTruthy();
});
test('ログアウトで認証とログイン要求を破棄する',async({page,context})=>{
 await page.goto('/login');
 await expect(page.getByRole('button',{name:'ログアウト',exact:true})).toHaveCount(0);
 const {requestId}=await (await context.request.post('/api/auth/request')).json();
 await context.request.post('/api/auth/complete',{data:{requestId}});
 await context.request.get(`/api/auth/status?requestId=${requestId}`);
 await page.goto('/expenses');
 await expect(page.getByRole('button',{name:'ログアウト',exact:true})).toBeVisible();
 await page.getByRole('link',{name:'新規登録'}).click();
 await page.getByRole('button',{name:'ログアウト',exact:true}).click();
 await expect(page).toHaveURL(/\/login$/);
 await expect(page.getByRole('button',{name:'ログアウト',exact:true})).toHaveCount(0);
 expect((await context.cookies()).filter(c=>['expense-cua-session','expense-cua-request'].includes(c.name))).toHaveLength(0);
 expect((await context.request.get(`/api/auth/status?requestId=${requestId}`)).status()).toBe(404);
 expect((await context.request.get('/api/expenses')).status()).toBe(401);
 for(const url of ['/expenses','/expenses/new']){
  await page.goto(url);await expect(page).toHaveURL(/\/login$/);
 }
});
