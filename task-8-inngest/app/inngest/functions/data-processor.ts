import { inngest } from "../client";

// 2.1b Multi-step: output of each step goes into the next one
export const dataProcessor = inngest.createFunction(
  { id: "data-processor", triggers: [{ event: "data/process" }] },
  async ({ step }) => {
    // Step 1: Fetch data
    const rawData = await step.run("fetch-data", async () => {
      console.log("Fetching data...");
      await new Promise((resolve) => setTimeout(resolve, 1000)); // simulate api call
      return { users: ["Alice", "Bob", "Charlie"] };
    });

    // Step 2: Transform data
    const transformedData = await step.run("transform-data", async () => {
      console.log("Transforming data...");
      return rawData.users.map((user) => ({
        name: user,
        email: `${user.toLowerCase()}@example.com`,
      }));
    });

    // Step 3: Save data
    const result = await step.run("save-data", async () => {
      console.log("Saving data...");
      await new Promise((resolve) => setTimeout(resolve, 500)); // simulate db save
      return { saved: transformedData.length, data: transformedData };
    });

    return result;
  }
);
