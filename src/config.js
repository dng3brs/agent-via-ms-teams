import { readFile } from "node:fs/promises";
import path from "node:path";
import TOML from "@iarna/toml";
export async function loadSettings(file, env = process.env) {
  let data;
  try {
    data = TOML.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Cannot read a valid TOML configuration");
  }
  const dsn = path.resolve(
    path.dirname(path.resolve(file)),
    data.database_path || "data/db.sqlite",
  );
  const positive = (value, name) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
      throw new Error(`${name} must be a finite positive number`);
    return value;
  };
  const stage = (name) => {
    const section = data[name];
    if (
      !section ||
      !Array.isArray(section.command) ||
      !section.command.length ||
      section.command.some(
        (arg) => typeof arg !== "string" || !arg.trim() || arg.includes("\0"),
      )
    )
      throw new Error(`${name}.command must be a nonempty string array`);
    return {
      command: section.command,
      timeout_seconds: positive(
        section.timeout_seconds,
        `${name}.timeout_seconds`,
      ),
    };
  };
  if (
    typeof data.storage_root !== "string" ||
    !data.storage_root.trim() ||
    data.storage_root.includes("\0")
  )
    throw new Error("storage_root is required");
  return {
    database_dsn: dsn,
    storage_root: path.resolve(
      path.dirname(path.resolve(file)),
      data.storage_root,
    ),
    poll_interval_seconds: positive(
      data.poll_interval_seconds ?? 10,
      "poll_interval_seconds",
    ),
    stage1: stage("stage1"),
    stage2: stage("stage2"),
  };
}
