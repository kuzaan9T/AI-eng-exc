# Task 8 - Inngest for AI Agents

All the functions from the Inngest lesson (steps, sleep, waitForEvent, retries, cron, queues, event-driven) plus a frontend so you don't have to go into the Inngest dashboard to send events.

Built with Next.js 16 + Inngest v4.

## What the frontend does

- one card per function with the sample payload, you can edit the JSON and hit **Send event**
- send the same event up to 20 times (good for the retry and concurrency demos)
- live runs list: queued / running / sleeping / waiting / completed / failed, with every step and its retries
- click a run to see its input and output
- **Approve / Reject** buttons on approval runs that are waiting (sends `workflow/approval` with the right requestId)
- **Cancel** a run that's still going, **Rerun** one that finished
- daily report (cron) results show on its card
- user registration goes through `/api/users/register` like a real signup
- history of what you sent (saved in the browser)
- shows if the dev server is running or not

## Run it

```bash
npm install
```

Make a `.env.local`:

```
INNGEST_DEV=1
```

Then two terminals:

```bash
npm run dev
```

```bash
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```

Open http://localhost:3000. The Inngest dashboard is still at http://localhost:8288 if you want it.

## Files

- `app/inngest/functions/` - the inngest functions
- `app/api/inngest/route.ts` - serve endpoint
- `app/api/send` - sends events from the page
- `app/api/runs` - reads runs from the dev server, plus cancel / rerun
- `app/api/reports` - cron report results
- `app/api/users/register` - register route that fires `user/registered`
- `app/ui/` - the frontend
- `lib/catalog.ts` - what each card shows

The runs/cancel/rerun stuff uses the dev server's graphql api (`localhost:8288/v0/gql`), the same one its own dashboard uses, so it's for local dev only.
