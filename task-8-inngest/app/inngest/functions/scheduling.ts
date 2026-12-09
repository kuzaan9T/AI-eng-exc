import { inngest } from "../client";
import { saveReport } from "@/lib/reports";

// 4.1 Delayed execution: sleep for X minutes, then send the reminder
export const reminder = inngest.createFunction(
  { id: "reminder", triggers: [{ event: "reminder/schedule" }] },
  async ({ event, step }) => {
    const { message, delayMinutes } = event.data;

    await step.sleep("wait-for-reminder", `${delayMinutes}m`);

    const sent = await step.run("send-reminder", async () => {
      console.log(`⏰ Reminder: ${message}`);
      return { message, sentAt: new Date().toISOString(), originalDelay: delayMinutes };
    });

    return sent;
  }
);

// 4.2 Cron job: runs every minute (change to "0 9 * * *" for 9 AM daily)
export const dailyReport = inngest.createFunction(
  { id: "daily-report", triggers: [{ cron: "*/1 * * * *" }] },
  async ({ step }) => {
    const report = await step.run("generate-report", async () => {
      const timestamp = new Date().toISOString();
      console.log(`📊 Generating daily report at ${timestamp}`);
      return {
        date: new Date().toDateString(),
        metrics: {
          users: Math.floor(Math.random() * 1000),
          revenue: Math.floor(Math.random() * 10000),
        },
        generatedAt: timestamp,
      };
    });

    // keep the last reports so the frontend can show them (cron runs have no event to follow)
    await step.run("store-report", async () => saveReport(report));

    return report;
  }
);
