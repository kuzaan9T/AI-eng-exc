// small helper to talk to the inngest dev server (the same graphql api its own dashboard uses)

export const DEV_SERVER_URL = process.env.INNGEST_BASE_URL || "http://localhost:8288";

export async function devGql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${DEV_SERVER_URL}/v0/gql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`dev server responded ${res.status}`);

  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data;
}

// "ai-agents-simple-greeter" -> "simple-greeter"
export function shortSlug(slug: string) {
  return slug.replace(/^ai-agents-/, "");
}

// steps the dev server adds on its own, not interesting to show
const INTERNAL_SPANS = new Set(["executor.nonstep", "Finalization", "Execution"]);

export type Step = { name: string; status: string; attempts: number; op: string | null };
export type Span = { name: string; status: string; attempts: number | null; stepOp: string | null };

export function cleanSteps(spans: Span[] = []): Step[] {
  return spans
    .filter((s) => !INTERNAL_SPANS.has(s.name))
    .map((s) => ({ name: s.name, status: s.status, attempts: s.attempts ?? 0, op: s.stepOp }));
}

// run output comes back in a few shapes, turn it into something readable
export function parseOutput(raw: string | null) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value) && value[0]?.op === "RunComplete") return value[0].data ?? null;
    if (value?.__serialized) return { error: value.name, message: value.message };
    return value;
  } catch {
    return raw;
  }
}
