# Task 1 – Smart Content Assistant

A Node.js CLI app that uses OpenAI to:

1. Take user input for a topic
2. Generate a blog post outline
3. Stream the output live to show progress
4. Summarize the outline in 2 sentences
5. Answer follow-up questions about the topic (keeps conversation context)

**Bonus:** temperature control — choose Factual (0.2), Balanced (0.7), Creative (1.2), or enter a custom value (0–2).

## Setup

```bash
cd task-1-text-generation
npm install
cp .env.example .env   # then add your OpenAI API key
npm start
```

## Example

```
=== Smart Content Assistant ===

Enter a blog post topic: Remote work productivity

Content style:
  1) Factual  (temperature 0.2)
  2) Balanced (temperature 0.7)
  3) Creative (temperature 1.2)
Choose [1-3 or number, default 2]: 3

--- Blog Post Outline ---
(streams live...)

--- Summary ---
(2 sentences)

You: What tools should I mention?
Assistant: ...
```
