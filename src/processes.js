import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
// Windows requires a Job Object created before child execution. Until the
// native launcher is available, fail closed rather than leave child writers.
export async function runProcess(command, { cwd, timeout_seconds }) {
  if (process.platform === "win32")
    return runWindows(command, cwd, timeout_seconds);
  return new Promise((resolve) => {
    let child,
      timedOut = false,
      done = false,
      timer;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    try {
      child = spawn(command[0], command.slice(1), {
        cwd,
        stdio: "ignore",
        shell: false,
        detached: true,
      });
    } catch {
      finish({ returncode: null, timed_out: false, start_failed: true });
      return;
    }
    child.on("error", () =>
      finish({ returncode: null, timed_out: false, start_failed: true }),
    );
    timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, timeout_seconds * 1000);
    child.on("close", (code) => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
      finish({
        returncode: timedOut ? null : code,
        timed_out: timedOut,
        start_failed: false,
      });
    });
  });
}

function runWindows(command, cwd, timeoutSeconds) {
  return new Promise((resolve) => {
    const spec = Buffer.from(
      JSON.stringify({
        command,
        cwd,
        timeout_ms: Math.max(
          1,
          Math.min(2147483647, Math.floor(timeoutSeconds * 1000)),
        ),
      }),
    ).toString("base64");
    const script = fileURLToPath(
      new URL("../native/job-runner.ps1", import.meta.url),
    );
    const executable = process.env.SystemRoot
      ? `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
      : "powershell.exe";
    let output = "",
      done = false;
    const finish = (result) => {
      if (!done) {
        done = true;
        resolve(result);
      }
    };
    let child;
    try {
      child = spawn(
        executable,
        [
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          script,
          "-Spec",
          spec,
        ],
        { stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
      );
    } catch {
      finish({ returncode: null, timed_out: false, start_failed: true });
      return;
    }
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", () =>
      finish({ returncode: null, timed_out: false, start_failed: true }),
    );
    child.on("close", (code) => {
      try {
        const result = JSON.parse(output);
        if (
          code !== 0 ||
          typeof result.start_failed !== "boolean" ||
          typeof result.timed_out !== "boolean"
        )
          throw new Error();
        if (result.timed_out) result.returncode = null;
        finish(result);
      } catch {
        finish({ returncode: null, timed_out: false, start_failed: true });
      }
    });
  });
}
