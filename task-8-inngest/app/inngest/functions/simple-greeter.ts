import { inngest } from "../client";

// 2.1 Basic step: one step.run()
export const simpleGreeter = inngest.createFunction(
  { id: "simple-greeter", triggers: [{ event: "greet/user" }] },
  async ({ event, step }) => {
    const result = await step.run("say-hello", async () => {
      const { name } = event.data;
      console.log(`Hello, ${name}!`);
      return {
        message: `Hello, ${name}!`,
        timestamp: new Date().toISOString(),
      };
    });

    return result;
  }
);
