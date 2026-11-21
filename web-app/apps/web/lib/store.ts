import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import type { Expense, LoginRequest } from "@expense/shared";
export const storageRoot = process.env.EXPENSE_STORAGE_DIR || process.cwd();
export const uploadsDir = path.join(storageRoot, "uploads");
const state = globalThis as typeof globalThis & { expenseWriteQueue?: Promise<unknown> };
export async function readStore<T>(name: string, fallback: T): Promise<T> {
 try { return JSON.parse(await readFile(path.join(storageRoot, "data", name), "utf8")); }
 catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback; throw error; }
}
export function updateStore<T,R>(name: string, fallback: T, mutate: (data: T) => R | Promise<R>): Promise<R> {
 const operation = (state.expenseWriteQueue || Promise.resolve()).then(async () => {
  const data = await readStore(name, fallback); const result = await mutate(data);
  const dir = path.join(storageRoot, "data"); await mkdir(dir, { recursive: true });
  const target = path.join(dir, name); const tmp = target + ".tmp";
  await writeFile(tmp, JSON.stringify(data, null, 2)); await rename(tmp, target); return result;
 }); state.expenseWriteQueue = operation.catch(() => {}); return operation;
}
export async function listExpenses() { return (await readStore<Expense[]>("expenses.json", [])).sort((a,b) => b.createdAt.localeCompare(a.createdAt)); }
export const loginStore = "login-requests.json";
export type LoginRequests = Record<string, LoginRequest>;
