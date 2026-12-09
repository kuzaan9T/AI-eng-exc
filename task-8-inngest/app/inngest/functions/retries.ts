import { NonRetriableError } from "inngest";
import { inngest } from "../client";

// 3.1 Automatic retries: fails ~70% of the time, inngest retries it (4 times by default)
export const apiFetcher = inngest.createFunction(
  { id: "api-fetcher", triggers: [{ event: "api/fetch" }] },
  async ({ event, step }) => {
    const { url } = event.data;

    const data = await step.run("fetch-api", async () => {
      console.log(`Fetching from ${url}...`);
      if (Math.random() > 0.3) {
        throw new Error("API temporarily unavailable");
      }
      return { url, data: "Success!" };
    });

    return data;
  }
);

// 3.2 Custom retry config: only retry twice
export const customRetryFunction = inngest.createFunction(
  { id: "custom-retry", retries: 2, triggers: [{ event: "test/custom-retry" }] },
  async ({ event, step }) => {
    return await step.run("flaky-step", async () => {
      if (event.data.shouldFail) throw new Error("Failing on purpose");
      return { ok: true };
    });
  }
);

// 3.3 Non-retriable errors: bad input fails right away, no retries
export const validationFunction = inngest.createFunction(
  { id: "validation", triggers: [{ event: "data/validate" }] },
  async ({ event, step }) => {
    const { email } = event.data;

    const isValid = await step.run("validate-email", async () => {
      if (!String(email ?? "").includes("@")) {
        // don't retry validation errors, they'll always fail
        throw new NonRetriableError("Invalid email format");
      }
      return { email, valid: true };
    });

    return isValid;
  }
);
