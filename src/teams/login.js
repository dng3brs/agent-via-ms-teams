import { launch } from "./common.js";
try {
  const context = await launch();
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto("https://teams.microsoft.com/", {
    waitUntil: "domcontentloaded",
  });
  console.log(
    "Edge で Teams にサインインしてください。完了したらブラウザーを閉じてください。",
  );
  await new Promise((resolve) => context.once("close", resolve));
} catch (error) {
  console.error(`ログイン用ブラウザーを起動できません: ${error.message}`);
  process.exitCode = 1;
}
