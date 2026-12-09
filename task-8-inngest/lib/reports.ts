// last reports from the cron job, kept in memory (on globalThis so dev hot reload doesn't wipe it)
export type Report = {
  date: string;
  metrics: { users: number; revenue: number };
  generatedAt: string;
};

const store = globalThis as unknown as { __reports?: Report[] };
store.__reports ??= [];

export function saveReport(report: Report) {
  store.__reports!.unshift(report);
  store.__reports!.splice(10);
  return { stored: true };
}

export function getReports() {
  return store.__reports!;
}
