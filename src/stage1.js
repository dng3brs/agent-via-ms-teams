import { writeFile, readFile, rename, access, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixedSkill, fixSkill } from "./skills.js";
import { runProcess } from "./processes.js";
import { delegate, callError } from "./cua.js";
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
async function publish(file, data) {
  const tmp = file + ".pending";
  await writeFile(tmp, JSON.stringify(data), { flag: "wx" });
  await rename(tmp, file);
}
export class Stage1Agent {
  constructor(settings, { stage2 = null, processRunner = runProcess } = {}) {
    Object.assign(this, { settings, stage2, processRunner });
  }
  async run(turn, context) {
    const manifest = path.join(context.turn_dir, "agent-context.json");
    const script = fileURLToPath(new URL("./stage1.js", import.meta.url));
    const cuaScript = fileURLToPath(new URL("./cua.js", import.meta.url));
    const data = {
      version: 1,
      request_id: turn.request_id,
      turn_no: turn.turn_no,
      host_skill_confirmation: true,
      timeout_seconds: this.settings.timeout_seconds,
      request_dir: context.request_dir,
      turn_dir: context.turn_dir,
      input_dir: context.input_dir,
      previous_turns: context.previous_turns,
      common_instructions: path.join(
        context.common_instructions_dir,
        "stage1.md",
      ),
      fixed_skill: await fixedSkill(context),
      available_skills: context.available_skills,
      confirm_skill_command: [
        process.execPath,
        script,
        "confirm-skill",
        manifest,
      ],
      artifacts: {
        status: path.join(context.turn_dir, "status.json"),
        execution: path.join(context.turn_dir, "execution.md"),
        message: path.join(context.output_dir, "message.md"),
      },
    };
    if (this.stage2)
      Object.assign(data, {
        stage2: this.stage2,
        cua_dispatch: "host-files",
        cua_command: [process.execPath, cuaScript, "--context", manifest],
      });
    await writeFile(manifest, JSON.stringify(data, null, 2), { flag: "wx" });
    let finished = false,
      result,
      failure;
    const running = this.processRunner(
      [...this.settings.command, "--context", manifest],
      { cwd: context.turn_dir, timeout_seconds: this.settings.timeout_seconds },
    )
      .then(
        (x) => {
          result = x;
        },
        (e) => {
          failure = e;
        },
      )
      .finally(() => {
        finished = true;
      });
    const deadline = performance.now() + this.settings.timeout_seconds * 1000;
    while (!finished) {
      const selection = path.join(context.turn_dir, "skill-selection.json"),
        confirmation = path.join(context.turn_dir, "skill-confirmation.json");
      if ((await exists(selection)) && !(await exists(confirmation))) {
        let outcome;
        try {
          const choice = JSON.parse(await readFile(selection, "utf8"));
          outcome = { path: (await fixSkill(context, choice.skill_id)).path };
        } catch {
          outcome = { error: "skill_confirmation_failed" };
        }
        await publish(confirmation, outcome);
      }
      for (const name of (await readdir(context.cua_dir))
        .filter((n) => /^call_/.test(n))
        .sort()) {
        const folder = path.join(context.cua_dir, name);
        if (
          (await exists(path.join(folder, "dispatch.json"))) &&
          !(await exists(path.join(folder, "outcome.json")))
        ) {
          try {
            await delegate(manifest, path.join(folder, "instruction.md"), {
              timeoutSeconds: Math.max(
                0.001,
                (deadline - performance.now()) / 1000,
              ),
              trustedContext: data,
              processRunner: this.processRunner,
            });
          } catch {}
        }
      }
      await pause(20);
    }
    await running;
    if (failure) throw failure;
    return { ...result, cua_error: await callError(context.turn_dir) };
  }
}
async function main(args) {
  if (args.length !== 3 || args[0] !== "confirm-skill")
    throw new Error("Invalid arguments");
  const data = JSON.parse(await readFile(args[1], "utf8"));
  const selection = path.join(data.turn_dir, "skill-selection.json"),
    confirmation = path.join(data.turn_dir, "skill-confirmation.json");
  await publish(selection, { skill_id: args[2] });
  const deadline = performance.now() + data.timeout_seconds * 1000;
  while (performance.now() < deadline) {
    try {
      const value = JSON.parse(await readFile(confirmation, "utf8"));
      if (value.error) throw new Error("Confirmation failed");
      console.log(value.path);
      return;
    } catch (e) {
      if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e;
    }
    await pause(20);
  }
  throw new Error("Confirmation timed out");
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 1;
  });
