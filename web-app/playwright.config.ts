import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"tests",workers:1,use:{baseURL:"http://localhost:3000"},webServer:{command:"pnpm dev:web",url:"http://localhost:3000",reuseExistingServer:false,env:{EXPENSE_STORAGE_DIR:"/tmp/expense-cua-e2e"}},reporter:"list"});
