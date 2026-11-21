import {
  readFile,
  readdir,
  cp,
  mkdir,
  rename,
  rm,
  lstat,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseDocument } from "yaml";
import { plainTree } from "./context.js";
async function load(folder) {
  await plainTree(folder);
  const text = (await readFile(path.join(folder, "SKILL.md"), "utf8")).replace(
    /^\uFEFF/,
    "",
  );
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") throw new Error("Invalid skill frontmatter");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("Invalid skill frontmatter");
  const doc = parseDocument(lines.slice(1, end).join("\n"), {
    uniqueKeys: true,
  });
  if (doc.errors.length) throw new Error("Invalid skill metadata");
  const meta = doc.toJS();
  const body = lines
    .slice(end + 1)
    .join("\n")
    .trim();
  if (
    !meta ||
    typeof meta !== "object" ||
    Array.isArray(meta) ||
    !body ||
    ["name", "description"].some(
      (key) => typeof meta[key] !== "string" || !meta[key].trim(),
    ) ||
    !Array.isArray(meta.businesses) ||
    !meta.businesses.length ||
    meta.businesses.some((x) => typeof x !== "string" || !x.trim())
  )
    throw new Error("Invalid skill metadata");
  return {
    skill: {
      id: path.basename(folder),
      name: meta.name,
      description: meta.description,
      businesses: meta.businesses,
      path: path.resolve(folder),
    },
    body,
  };
}
export async function discoverSkills(source) {
  await plainTree(source);
  const entries = await readdir(source, { withFileTypes: true });
  const result = [];
  for (const entry of entries
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name)))
    result.push((await load(path.join(source, entry.name))).skill);
  return result;
}
export async function readSkill(skill) {
  return load(skill.path);
}
export async function fixedSkill(context) {
  const target = path.join(context.request_dir, "skills");
  try {
    await lstat(target);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  await plainTree(target);
  const entries = await readdir(target, { withFileTypes: true });
  if (entries.length !== 1 || !entries[0].isDirectory())
    throw new Error("Fixed skills directory must contain exactly one skill");
  return (await load(path.join(target, entries[0].name))).skill;
}
export async function fixSkill(context, id) {
  const target = path.join(context.request_dir, "skills");
  try {
    await lstat(target);
    throw new Error("A fixed skill cannot be replaced");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const candidate = context.available_skills.find((s) => s.id === id);
  if (!candidate) throw new Error("Selection must be from supplied catalog");
  await load(candidate.path);
  await plainTree(context.request_dir);
  const staging = path.join(context.request_dir, `.skill-${randomUUID()}`);
  await mkdir(staging);
  try {
    await cp(candidate.path, path.join(staging, candidate.id), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    await load(path.join(staging, candidate.id));
    await rename(staging, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return (await load(path.join(target, candidate.id))).skill;
}
