import { inngest } from "../client";

// 2.2 step.sleep(): wait 2 seconds between emails (rate limiting)
export const emailSender = inngest.createFunction(
  { id: "email-sender", triggers: [{ event: "email/send" }] },
  async ({ event, step }) => {
    const { emails } = event.data as { emails: string[] };
    const results = [];

    for (const email of emails) {
      const result = await step.run(`send-email-${email}`, async () => {
        console.log(`Sending email to ${email}...`);
        await new Promise((resolve) => setTimeout(resolve, 200)); // simulate email api
        return { email, status: "sent", timestamp: new Date().toISOString() };
      });

      results.push(result);

      if (email !== emails[emails.length - 1]) {
        await step.sleep("rate-limit-delay", "2s");
      }
    }

    return { sent: results.length, results };
  }
);
