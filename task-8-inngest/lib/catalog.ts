// what the frontend shows for every function: event name, explanation, and the sample payload from the lesson

export type CatalogItem = {
  id: string; // function id
  title: string;
  event: string | null; // null = cron, no event to send
  concept: string;
  section: string;
  description: string;
  payload: Record<string, unknown>;
  tryThis?: string;
};

export const CATALOG: CatalogItem[] = [
  {
    id: "simple-greeter",
    title: "Simple Greeter",
    event: "greet/user",
    concept: "step.run()",
    section: "2.1",
    description: "One step that says hello. The simplest possible Inngest function.",
    payload: { name: "Alice" },
  },
  {
    id: "data-processor",
    title: "Data Processor",
    event: "data/process",
    concept: "Multi-step",
    section: "2.1b",
    description: "Fetch → transform → save. Each step uses the output of the one before it.",
    payload: { source: "api" },
  },
  {
    id: "email-sender",
    title: "Email Sender",
    event: "email/send",
    concept: "step.sleep()",
    section: "2.2",
    description: "Sends emails one by one and waits 2 seconds between each (rate limiting).",
    payload: { emails: ["alice@example.com", "bob@example.com", "charlie@example.com"] },
  },
  {
    id: "approval-workflow",
    title: "Approval Workflow",
    event: "workflow/start",
    concept: "step.waitForEvent()",
    section: "2.3",
    description: "Pauses and waits for someone to approve or reject. Use the buttons that show up while it's waiting.",
    payload: { requestId: "req-123", action: "deploy-to-production" },
    tryThis: "Send it, then click Approve or Reject on the run.",
  },
  {
    id: "api-fetcher",
    title: "API Fetcher",
    event: "api/fetch",
    concept: "Automatic retries",
    section: "3.1",
    description: "Fails about 70% of the time on purpose. Inngest retries it with backoff until it works.",
    payload: { url: "https://api.example.com/data" },
    tryThis: "Send it 3 times and watch some runs retry.",
  },
  {
    id: "custom-retry",
    title: "Custom Retry",
    event: "test/custom-retry",
    concept: "retries: 2",
    section: "3.2",
    description: "Only retries twice. Set shouldFail to true to see it give up after 2 retries.",
    payload: { shouldFail: true },
  },
  {
    id: "validation",
    title: "Email Validation",
    event: "data/validate",
    concept: "NonRetriableError",
    section: "3.3",
    description: "A bad email fails right away with no retries, because retrying won't fix bad input.",
    payload: { email: "not-an-email" },
    tryThis: 'Try it as is (fails instantly), then with "alice@example.com".',
  },
  {
    id: "reminder",
    title: "Scheduled Reminder",
    event: "reminder/schedule",
    concept: "Delayed execution",
    section: "4.1",
    description: "Sleeps for delayMinutes, then sends the reminder.",
    payload: { message: "Don't forget the meeting!", delayMinutes: 1 },
  },
  {
    id: "daily-report",
    title: "Daily Report",
    event: null,
    concept: "Cron job",
    section: "4.2",
    description: "Runs by itself every minute (cron */1 * * * *). Nothing to send, the latest reports show up here.",
    payload: {},
  },
  {
    id: "batch-processor",
    title: "Batch Processor",
    event: "batch/process",
    concept: "Parallel steps",
    section: "5.1",
    description: "Every item becomes its own step and they all run at the same time.",
    payload: { items: ["item1", "item2", "item3", "item4", "item5"] },
  },
  {
    id: "limited-concurrency",
    title: "Limited Concurrency",
    event: "task/process",
    concept: "concurrency: 2",
    section: "5.2",
    description: "Each run takes 4 seconds and only 2 can run at once. The rest wait in the queue.",
    payload: { task: "resize-image" },
    tryThis: "Send it 5 times: 2 run, 3 wait their turn.",
  },
  {
    id: "send-welcome-email",
    title: "User Registration",
    event: "user/registered",
    concept: "Event-driven",
    section: "6.1",
    description: "Goes through the normal /api/users/register route, which creates the user and sends the event.",
    payload: { name: "Alice", email: "alice@example.com" },
  },
];

// events the frontend is allowed to send (+ the approval reply)
export const ALLOWED_EVENTS = new Set([...CATALOG.map((c) => c.event).filter(Boolean), "workflow/approval"] as string[]);
