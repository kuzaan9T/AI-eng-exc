import { inngest } from "../client";

// 5.1 Batch processing: every item is its own step, all run in parallel
export const batchProcessor = inngest.createFunction(
  { id: "batch-processor", triggers: [{ event: "batch/process" }] },
  async ({ event, step }) => {
    const { items } = event.data as { items: string[] };
    console.log(`Processing ${items.length} items...`);

    const results = await Promise.all(
      items.map((item, index) =>
        step.run(`process-item-${index}`, async () => {
          console.log(`Processing item: ${item}`);
          await new Promise((resolve) => setTimeout(resolve, 500));
          return { item, processed: true, timestamp: new Date().toISOString() };
        })
      )
    );

    return { processed: results.length, results };
  }
);

// 5.2 Concurrency control: only 2 of these can run at the same time
export const limitedConcurrency = inngest.createFunction(
  { id: "limited-concurrency", concurrency: { limit: 2 }, triggers: [{ event: "task/process" }] },
  async ({ event, step }) => {
    return await step.run("do-task", async () => {
      // takes a few seconds so you can see the others wait in line
      await new Promise((resolve) => setTimeout(resolve, 4000));
      return { task: event.data.task, finishedAt: new Date().toISOString() };
    });
  }
);
