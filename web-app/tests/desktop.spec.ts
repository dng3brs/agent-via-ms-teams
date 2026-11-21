import { test, expect } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('Electron画面は明示的なマウスクリックで承認する', async ({ page }) => {
 await page.addInitScript(() => {
  const state = window as unknown as { expenseDesktop: unknown; approvals: number };
  state.approvals = 0;
  state.expenseDesktop = {
   getRequest: async () => '11111111-1111-1111-1111-111111111111',
   onRequest: () => {},
   completeLogin: async () => { state.approvals++; return { success: true }; }
  };
 });
 await page.goto(pathToFileURL(path.resolve('apps/desktop/dist/renderer/index.html')).href);
 const button = page.getByRole('button', { name: 'ログイン', exact: true });
 await expect(button).toBeEnabled();
 await button.focus(); await page.keyboard.press('Enter');
 expect(await page.evaluate(() => (window as unknown as { approvals: number }).approvals)).toBe(0);
 await button.click();
 await expect(page.getByRole('status')).toHaveText('ログインしました。Webアプリに戻ってください。');
 expect(await page.evaluate(() => (window as unknown as { approvals: number }).approvals)).toBe(1);
});
