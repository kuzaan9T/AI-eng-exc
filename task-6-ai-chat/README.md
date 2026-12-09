# AI Chat Assistant

Chat with an AI assistant that can answer questions and generate images. Conversations are saved, so you can go back to an old chat from the sidebar or start a new one.

- answers stream in live and are rendered as markdown
- ask for a picture ("generate an image of a cat astronaut") and the AI makes it with gpt-image-2, shown right in the chat with a download link
- sidebar with previous conversations: open, delete, or start a new chat. The first message becomes the chat title
- dashboard with stats (conversations, messages, images) and recent chats
- works on mobile (the sidebar becomes a slide-out menu)

Stack: Node.js, Express, MongoDB (Mongoose), OpenAI. The frontend is plain HTML/CSS/JS.

## Setup

You need Node.js 20+ and MongoDB running locally.

```bash
cd task-6-ai-chat
npm install
cp .env.example .env    # add your OpenAI key
npm start
```

Open http://localhost:3000

## How it works

- the AI decides when to make an image. It has a `generate_image` tool and calls it when you ask for a picture. Normal questions are just answered with text
- replies stream to the browser with server-sent events: text chunks, then image start / image done, then done
- generated images are saved to `generated/` and the url goes into the message in MongoDB
- the last 20 messages of a chat are sent to the model so it remembers the conversation
- if you close the page while it's answering, the OpenAI request gets cancelled

Files:

```
src/server.js     express routes, streaming, saving messages
src/ai.js         openai chat (streaming + image tool) and image generation
src/models.js     Conversation and Message schemas
public/index.html dashboard
public/chat.html  chat page with the sidebar
public/chat.js    chat logic (sidebar, streaming, markdown, images)
```

## API

| Method | Route | |
|---|---|---|
| GET | `/api/conversations` | list of chats, newest first |
| POST | `/api/conversations` | start a new chat |
| GET | `/api/conversations/:id` | a chat with its messages |
| DELETE | `/api/conversations/:id` | delete a chat (and its images) |
| POST | `/api/conversations/:id/messages` | send `{ content }`, the answer streams back |
| GET | `/api/stats` | numbers for the dashboard |

## Notes

- `IMAGE_MODEL` defaults to `gpt-image-2` because dall-e-3 is retired on newer accounts. `CHAT_MODEL` defaults to `gpt-4o-mini`
- an image costs a few cents, and the dashboard shows how many you've made
- if MongoDB isn't running the server won't start, check the MongoDB service
