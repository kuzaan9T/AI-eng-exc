import { inngest } from "../client";

// 6.1 Event-driven: runs when /api/users/register sends "user/registered"
export const sendWelcomeEmail = inngest.createFunction(
  { id: "send-welcome-email", triggers: [{ event: "user/registered" }] },
  async ({ event, step }) => {
    const { name, email } = event.data;

    const sent = await step.run("send-welcome-email", async () => {
      console.log(`Sending welcome email to ${email}`);
      return { to: email, subject: `Welcome, ${name}!`, sentAt: new Date().toISOString() };
    });

    await step.sleep("wait-a-bit", "3s");

    const tip = await step.run("send-getting-started-tips", async () => {
      return { to: email, subject: "3 tips to get started", sentAt: new Date().toISOString() };
    });

    return { emails: [sent, tip] };
  }
);
