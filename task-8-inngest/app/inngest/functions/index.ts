import { simpleGreeter } from "./simple-greeter";
import { dataProcessor } from "./data-processor";
import { emailSender } from "./email-sender";
import { approvalWorkflow } from "./approval-workflow";
import { apiFetcher, customRetryFunction, validationFunction } from "./retries";
import { reminder, dailyReport } from "./scheduling";
import { batchProcessor, limitedConcurrency } from "./queues";
import { sendWelcomeEmail } from "./user-registered";

export const functions = [
  simpleGreeter,
  dataProcessor,
  emailSender,
  approvalWorkflow,
  apiFetcher,
  customRetryFunction,
  validationFunction,
  reminder,
  dailyReport,
  batchProcessor,
  limitedConcurrency,
  sendWelcomeEmail,
];
