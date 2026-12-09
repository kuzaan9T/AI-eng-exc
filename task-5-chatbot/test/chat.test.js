import { describe, test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb } from "./helpers.js";
import { handleChat, runTool, setClient, getHistory, clearHistory } from "../src/chat.js";
import { seedDatabase } from "../src/seed.js";
import { Message, ToolUsage, Preference } from "../src/models.js";
import { ValidationError } from "../src/lib/errors.js";

// fake openai client that plays back a list of responses
function fakeClient(responses) {
  const requests = [];
  return {
    requests,
    chat: {
      completions: {
        create: async (req) => {
          requests.push(structuredClone(req));
          const next = responses.shift();
          if (next instanceof Error) throw next;
          return { choices: [{ message: next }] };
        },
      },
    },
  };
}

const toolCall = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

const SESSION = "test-session-1";

describe("chat", () => {
  before(async () => {
    await setupDb("chat");
    await seedDatabase();
  });
  after(teardownDb);
  beforeEach(() => Promise.all([Message.deleteMany({}), ToolUsage.deleteMany({})]));

  test("runs the tool the model asks for and returns its result", async () => {
    const client = fakeClient([
      { role: "assistant", content: null, tool_calls: [toolCall("c1", "query_database", { collection: "movies", filters: [{ field: "genre", op: "eq", value: "sci-fi" }] })] },
      { role: "assistant", content: "Here are the 6 sci-fi movies." },
    ]);
    setClient(client);

    const res = await handleChat(SESSION, "Show me all sci-fi movies");
    assert.equal(res.reply, "Here are the 6 sci-fi movies.");
    assert.equal(res.results.length, 1);
    assert.equal(res.results[0].type, "table");
    assert.equal(res.results[0].total, 6);

    // the tool result was sent back to the model
    const toolMsg = client.requests[1].messages.find((m) => m.role === "tool");
    assert.match(toolMsg.content, /Inception/);
  });

  test("saves conversation history and tool usage", async () => {
    setClient(fakeClient([{ role: "assistant", content: "Hi there!" }]));
    await handleChat(SESSION, "hello");

    const history = await getHistory(SESSION);
    assert.deepEqual(history.map((m) => m.role), ["user", "assistant"]);
    assert.equal(history[1].content, "Hi there!");

    setClient(fakeClient([
      { role: "assistant", content: null, tool_calls: [toolCall("c1", "query_database", { collection: "users", count: true })] },
      { role: "assistant", content: "12 users." },
    ]));
    await handleChat(SESSION, "how many users?");
    const usage = await ToolUsage.find({ tool: "query_database" });
    assert.equal(usage.length, 1);
    assert.equal(usage[0].success, true);
  });

  test("sends previous messages to the model", async () => {
    setClient(fakeClient([{ role: "assistant", content: "first" }]));
    await handleChat(SESSION, "my first message");

    const client = fakeClient([{ role: "assistant", content: "second" }]);
    setClient(client);
    await handleChat(SESSION, "my second message");

    const contents = client.requests[0].messages.map((m) => m.content);
    assert.ok(contents.includes("my first message"));
    assert.ok(contents.includes("first"));
  });

  test("tool errors become friendly error results instead of crashing", async () => {
    setClient(fakeClient([
      { role: "assistant", content: null, tool_calls: [toolCall("c1", "query_database", { collection: "secrets" })] },
      { role: "assistant", content: "Sorry, that collection doesn't exist." },
    ]));
    const res = await handleChat(SESSION, "show me secrets");
    assert.equal(res.results[0].type, "error");
    assert.match(res.results[0].message, /Unknown collection/);

    const usage = await ToolUsage.findOne({ tool: "query_database" });
    assert.equal(usage.success, false);
  });

  test("unknown tool", async () => {
    const res = await runTool("delete_everything", {}, SESSION);
    assert.equal(res.type, "error");
  });

  test("save_preferences stores genre and joke category", async () => {
    await runTool("save_preferences", { favorite_genre: "Horror", joke_category: "programming" }, SESSION);
    const pref = await Preference.findOne({ sessionId: SESSION });
    assert.equal(pref.favorite_genre, "horror");
    assert.equal(pref.joke_category, "programming");
  });

  test("openai failure gives a friendly error", async () => {
    setClient(fakeClient([new Error("connection reset")]));
    await assert.rejects(handleChat(SESSION, "hi"), /AI service isn't responding/);
  });

  test("validates the message and session", async () => {
    await assert.rejects(handleChat(SESSION, "   "), ValidationError);
    await assert.rejects(handleChat(SESSION, "x".repeat(1001)), /too long/);
    await assert.rejects(handleChat("bad id!", "hi"), /session/);
  });

  test("clear history", async () => {
    setClient(fakeClient([{ role: "assistant", content: "ok" }]));
    await handleChat(SESSION, "hello");
    const { deleted } = await clearHistory(SESSION);
    assert.equal(deleted, 2);
    assert.equal((await getHistory(SESSION)).length, 0);
  });
});
