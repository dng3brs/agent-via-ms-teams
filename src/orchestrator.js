import { startNextTurn } from "./queue.js";
import { prepareTurn } from "./context.js";
import { finishTurn } from "./completion.js";

// Exactly one worker may operate against a database, as in the Python version.
export class Orchestrator {
  #running = false;
  constructor({
    settings,
    connect,
    agent,
    instructionSource,
    skillSource = null,
    completionNoticeRequired = false,
  }) {
    Object.assign(this, {
      settings,
      connect,
      agent,
      instructionSource,
      skillSource,
      completionNoticeRequired,
    });
  }
  async runOnce() {
    if (this.#running)
      throw new Error("This orchestrator is already executing a cycle");
    this.#running = true;
    try {
      let client = await this.connect();
      let turn;
      try {
        turn = await startNextTurn(client);
      } finally {
        await client.end();
      }
      if (!turn) return null;
      const context = await prepareTurn(
        this.settings.storage_root,
        turn,
        this.instructionSource,
        { skillSource: this.skillSource },
      );
      const process = await this.agent.run(turn, context);
      client = await this.connect();
      let result;
      try {
        result = await finishTurn(client, turn, context.turn_dir, process, {
          completionNoticeRequired: this.completionNoticeRequired,
        });
      } finally {
        await client.end();
      }
      return { turn, context, result };
    } finally {
      this.#running = false;
    }
  }
  async runForever({
    shouldStop = () => false,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = {}) {
    while (!shouldStop())
      if (!(await this.runOnce()))
        await sleep(this.settings.poll_interval_seconds * 1000);
  }
}
