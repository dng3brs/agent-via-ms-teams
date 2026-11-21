export function transition(source, target, hasInbound = false) {
  if (
    !(
      (source === "pending" && target === "running" && hasInbound) ||
      (source === "waiting" && target === "pending" && hasInbound) ||
      (source === "running" &&
        ["waiting", "completed", "unsupported", "cancelled", "failed"].includes(
          target,
        ))
    )
  )
    throw new Error("Invalid request state transition");
  return target;
}
export function isCandidate(state, hasInbound) {
  return ["pending", "waiting"].includes(state) && hasInbound;
}

// Restrict the grammar to exactly two primitive-valued JSON properties. This
// also rejects duplicate properties, which JSON.parse alone would discard.
export function parseStatus(text, completionNoticeRequired = false) {
  const string =
    '"(?:[^"\\\\\\x00-\\x1f]|\\\\(?:["\\\\/bfnrt]|u[0-9a-fA-F]{4}))*"';
  const pair = `(${string})\\s*:\\s*(${string}|true|false)`;
  const match = new RegExp(
    `^\\s*\\{\\s*${pair}\\s*,\\s*${pair}\\s*\\}\\s*$`,
  ).exec(text);
  if (!match) throw new Error("Invalid status JSON");
  const key1 = JSON.parse(match[1]);
  const key2 = JSON.parse(match[3]);
  if (
    key1 === key2 ||
    ![key1, key2].includes("status") ||
    ![key1, key2].includes("send_message")
  )
    throw new Error("Expected exactly status and send_message");
  const data = { [key1]: JSON.parse(match[2]), [key2]: JSON.parse(match[4]) };
  if (
    !["waiting", "completed", "unsupported", "cancelled"].includes(
      data.status,
    ) ||
    typeof data.send_message !== "boolean" ||
    (!data.send_message &&
      (data.status !== "completed" || completionNoticeRequired))
  )
    throw new Error("Invalid agent result");
  return { state: data.status, send_message: data.send_message };
}
