import { readFile, writeFile, readdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { plainTree } from "./context.js";
import { fixedSkill } from "./skills.js";
import { runProcess } from "./processes.js";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function exists(file) {
  try {
    await access(file);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
}
async function calls(root) {
  return (await readdir(root))
    .filter((n) => n.startsWith("call_"))
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
    .map((n) => path.join(root, n));
}
export async function callError(turnDir) {
  for (const folder of await calls(path.join(turnDir, "cua"))) {
    try {
      const outcome = JSON.parse(
        await readFile(path.join(folder, "outcome.json"), "utf8"),
      );
      if (
        ["cua_exit", "cua_timeout", "cua_result_missing"].includes(
          outcome.error,
        )
      )
        return outcome.error;
      if (
        outcome.error !== null ||
        !(await readFile(path.join(folder, "result.md"), "utf8")).trim()
      )
        return "cua_result_missing";
    } catch {
      return "cua_result_missing";
    }
  }
  return null;
}
export async function delegate(
  manifest,
  instruction,
  {
    timeoutSeconds = null,
    trustedContext = null,
    processRunner = runProcess,
  } = {},
) {
  const data = trustedContext || JSON.parse(await readFile(manifest, "utf8"));
  const root = path.join(data.turn_dir, "cua"),
    target = path.resolve(instruction),
    folder = path.dirname(target);
  await plainTree(root);
  if (
    path.dirname(folder) !== root ||
    !/^call_\d{3,}$/.test(path.basename(folder)) ||
    path.basename(target) !== "instruction.md"
  )
    throw new Error("Invalid call path");
  const all = await calls(root);
  if (
    !all.length ||
    all.at(-1) !== folder ||
    all.some(
      (p, i) => path.basename(p) !== `call_${String(i + 1).padStart(3, "0")}`,
    )
  )
    throw new Error("Calls must be contiguous");
  for (const previous of all.slice(0, -1)) {
    const outcome = JSON.parse(
      await readFile(path.join(previous, "outcome.json"), "utf8"),
    );
    if (outcome.error !== null) throw new Error("Previous call failed");
  }
  const context = path.join(folder, "cua-context.json");
  await writeFile(
    context,
    JSON.stringify(
      {
        ...data,
        instruction: target,
        fixed_skill: await fixedSkill({ request_dir: data.request_dir }),
        result: path.join(folder, "result.md"),
        writable_dir: folder,
        common_instructions: path.join(
          data.request_dir,
          "common_instructions",
          "stage2.md",
        ),
        previous_calls: all.slice(0, -1),
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  let error = "cua_result_missing";
  try {
    const original = await readFile(target);
    if (
      !new TextDecoder("utf-8", { fatal: true }).decode(original).trim() ||
      (await exists(path.join(folder, "result.md")))
    )
      throw new Error("Invalid instruction");
    const limit =
      timeoutSeconds === null
        ? data.stage2.timeout_seconds
        : Math.min(timeoutSeconds, data.stage2.timeout_seconds);
    const result = await processRunner(
      [...data.stage2.command, "--context", context],
      { cwd: folder, timeout_seconds: limit },
    );
    error = result.timed_out
      ? "cua_timeout"
      : result.start_failed || result.returncode !== 0
        ? "cua_exit"
        : null;
    if (error === null) {
      await plainTree(folder);
      if (
        !original.equals(await readFile(target)) ||
        !(await readFile(path.join(folder, "result.md"), "utf8")).trim()
      )
        error = "cua_result_missing";
    }
  } catch {
    error = error || "cua_result_missing";
  } finally {
    await writeFile(
      path.join(folder, "outcome.json"),
      JSON.stringify({ error }),
      { flag: "wx" },
    );
  }
  if (error) throw new Error(error);
  return path.join(folder, "result.md");
}
export async function dispatch(manifest, instruction) {
  const data = JSON.parse(await readFile(manifest, "utf8"));
  if (data.cua_dispatch !== "host-files")
    return delegate(manifest, instruction);
  const target = path.resolve(instruction),
    folder = path.dirname(target),
    root = path.join(data.turn_dir, "cua");
  await plainTree(root);
  if (
    path.dirname(folder) !== root ||
    !/^call_\d{3,}$/.test(path.basename(folder)) ||
    path.basename(target) !== "instruction.md"
  )
    throw new Error("Invalid call path");
  await writeFile(
    path.join(folder, "dispatch.json"),
    JSON.stringify({ version: 1 }),
    { flag: "wx" },
  );
  const deadline =
    performance.now() + (data.stage2.timeout_seconds + 10) * 1000;
  while (performance.now() < deadline) {
    try {
      const result = JSON.parse(
        await readFile(path.join(folder, "outcome.json"), "utf8"),
      );
      if (result.error !== null || Object.keys(result).length !== 1)
        throw new Error("CUA failed");
      return path.join(folder, "result.md");
    } catch (e) {
      if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e;
    }
    await pause(50);
  }
  throw new Error("Host dispatch timed out");
}
async function main(args) {
  if (
    args.length !== 4 ||
    args[0] !== "--context" ||
    args[2] !== "--instruction"
  )
    throw new Error("Invalid arguments");
  console.log(await dispatch(args[1], args[3]));
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 1;
  });
