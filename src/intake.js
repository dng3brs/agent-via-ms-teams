import { connect } from "./database.js";
import { loadSettings } from "./config.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { migrate, createRequest, receive } from "./queue.js";

async function main(args) {
  const [command, ...rest] = args;
  if (command === "--help" || command === "-h") {
    console.log(
      "Usage: node src/intake.js migrate | create-request | receive REQUEST_ID --body-file PATH [--attach PATH ...]",
    );
    return;
  }
  const dsn = (await loadSettings("config.local.toml")).database_dsn;
  const client = await connect(dsn);
  try {
    if (command === "migrate" && rest.length === 0) {
      await migrate(client);
      console.log("Schema version 1 ready");
    } else if (command === "create-request" && rest.length === 0)
      console.log(await createRequest(client));
    else if (command === "receive" && rest.length) {
      const requestId = rest.shift();
      let bodyFile;
      const attachments = [];
      while (rest.length) {
        const option = rest.shift(),
          file = rest.shift();
        if (!file) throw new Error("Missing option value");
        if (option === "--body-file" && !bodyFile) bodyFile = file;
        else if (option === "--attach")
          attachments.push({
            filename: path.basename(file),
            content: await readFile(file),
          });
        else throw new Error("Invalid option");
      }
      if (!bodyFile) throw new Error("Missing body");
      console.log(
        await receive(
          client,
          requestId,
          await readFile(bodyFile, "utf8"),
          attachments,
        ),
      );
    } else throw new Error("Invalid command");
  } finally {
    await client.end();
  }
}
main(process.argv.slice(2)).catch(() => {
  console.error(
    "Intake failed. Check database configuration, schema, request ID and input files.",
  );
  process.exitCode = 1;
});
