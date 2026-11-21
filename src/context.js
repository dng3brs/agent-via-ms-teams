import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  readdir,
  lstat,
  stat,
} from "node:fs/promises";

export function safeFilename(name) {
  if (
    typeof name !== "string" ||
    !name ||
    name.length > 240 ||
    /[ .]$/.test(name) ||
    /[<>:"/\\|?*\x00-\x1f]/.test(name) ||
    /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(
      name,
    )
  )
    throw new Error("Attachment filename is not a safe Windows basename");
  return name;
}
export async function plainTree(target) {
  let info;
  try {
    info = await lstat(target);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  if (info.isSymbolicLink())
    throw new Error("Context paths must not contain links or reparse points");
  if (info.isDirectory())
    for (const name of await readdir(target))
      await plainTree(path.join(target, name));
}
async function exists(target) {
  try {
    await lstat(target);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
}
export async function prepareTurn(
  storageRoot,
  turn,
  instructionSource,
  { skillSource = null } = {},
) {
  if (
    typeof turn.request_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      turn.request_id,
    )
  )
    throw new Error("Request ID must be a canonical UUID");
  if (
    !Number.isInteger(turn.turn_no) ||
    turn.turn_no < 1 ||
    !turn.messages?.length
  )
    throw new Error(
      "A positive turn number and fixed inbound inputs are required",
    );
  const seen = new Set();
  for (const message of turn.messages) {
    const id = String(message.id);
    if (
      !/^[1-9][0-9]*$/.test(id) ||
      seen.has(id) ||
      message.request_id !== turn.request_id ||
      message.turn_no !== turn.turn_no ||
      message.direction !== "inbound"
    )
      throw new Error("Invalid fixed inbound input");
    seen.add(id);
    for (const attachment of message.attachments)
      safeFilename(attachment.filename);
  }
  const root = path.resolve(storageRoot),
    request = path.join(root, turn.request_id),
    turns = path.join(request, "turns");
  const turnName = (n) => `turn_${String(n).padStart(3, "0")}`;
  const current = path.join(turns, turnName(turn.turn_no));
  const previous = Array.from({ length: turn.turn_no - 1 }, (_, i) =>
    path.join(turns, turnName(i + 1)),
  );
  await plainTree(request);
  let snapshots;
  if (turn.turn_no === 1) {
    if (await exists(request))
      throw new Error("Request context already exists");
    snapshots = await Promise.all(
      ["stage1.md", "stage2.md"].map((name) =>
        readFile(path.join(instructionSource, name)),
      ),
    );
  } else {
    if (await exists(current)) throw new Error("Current turn already exists");
    for (const item of previous)
      if (!(await stat(item)).isDirectory())
        throw new Error("Earlier turn history missing");
    for (const name of ["stage1.md", "stage2.md"])
      if (
        !(await stat(path.join(request, "common_instructions", name))).isFile()
      )
        throw new Error("Instruction snapshot missing");
    const names = await readdir(turns);
    if (
      names.length !== previous.length ||
      names.some((name) => !previous.includes(path.join(turns, name)))
    )
      throw new Error("Unexpected turn history");
  }
  const { fixedSkill, discoverSkills } = await import("./skills.js");
  const preliminary = { request_dir: request };
  const available =
    skillSource && !(await fixedSkill(preliminary))
      ? await discoverSkills(skillSource)
      : [];
  await mkdir(root, { recursive: true });
  const staging = path.join(root, `.prepare-${randomUUID()}`);
  await mkdir(staging);
  try {
    let staged;
    if (turn.turn_no === 1) {
      await mkdir(path.join(staging, "common_instructions"));
      for (const [i, name] of ["stage1.md", "stage2.md"].entries())
        await writeFile(
          path.join(staging, "common_instructions", name),
          snapshots[i],
          { flag: "wx" },
        );
      staged = path.join(staging, "turns", turnName(turn.turn_no));
    } else staged = path.join(staging, turnName(turn.turn_no));
    for (const name of ["input", "output", "cua"])
      await mkdir(path.join(staged, name), { recursive: true });
    for (const message of turn.messages) {
      const folder = path.join(staged, "input", String(message.id));
      await mkdir(path.join(folder, "attachments"), { recursive: true });
      await writeFile(path.join(folder, "message.md"), message.body, {
        flag: "wx",
      });
      for (const [index, attachment] of message.attachments.entries())
        await writeFile(
          path.join(
            folder,
            "attachments",
            `${String(index + 1).padStart(3, "0")}_${attachment.filename}`,
          ),
          attachment.content,
          { flag: "wx" },
        );
    }
    if (turn.turn_no === 1) await rename(staging, request);
    else await rename(staged, current);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return {
    request_dir: request,
    turn_dir: current,
    previous_turns: previous,
    input_dir: path.join(current, "input"),
    output_dir: path.join(current, "output"),
    cua_dir: path.join(current, "cua"),
    common_instructions_dir: path.join(request, "common_instructions"),
    available_skills: available,
  };
}
