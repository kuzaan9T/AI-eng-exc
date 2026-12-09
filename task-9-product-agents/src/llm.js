import OpenAI from "openai";

const client = new OpenAI({ maxRetries: 2 });
export const MODEL = process.env.MODEL || "gpt-4.1-mini";

// ask for json that always matches the schema
export async function askJson({ system, user, schema, name = "result", temperature = 0.2 }) {
  const res = await client.chat.completions.create({
    model: MODEL,
    temperature,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
  });
  return JSON.parse(res.choices[0].message.content);
}

// let the model call tools in a loop until it's done (or hits maxCalls)
export async function runWithTools({ system, user, tools, handlers, maxCalls = 6, onToolCall }) {
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  let calls = 0;

  for (let turn = 0; turn < maxCalls + 2; turn++) {
    const res = await client.chat.completions.create({
      model: MODEL,
      temperature: 0.2,
      messages,
      tools,
      tool_choice: calls >= maxCalls ? "none" : "auto",
    });
    const msg = res.choices[0].message;
    messages.push(msg);

    if (!msg.tool_calls?.length) return msg.content || "";

    for (const tc of msg.tool_calls) {
      calls++;
      let output;
      try {
        const args = JSON.parse(tc.function.arguments || "{}");
        onToolCall?.(tc.function.name, args);
        output = calls > maxCalls ? { error: "tool limit reached, stop and summarize" } : await handlers[tc.function.name](args);
      } catch (err) {
        output = { error: err.message };
      }
      messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(output) });
    }
  }
  return "";
}

// small helper for tool definitions
export function tool(name, description, properties, required = Object.keys(properties)) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: { type: "object", properties, required, additionalProperties: false },
      strict: true,
    },
  };
}
