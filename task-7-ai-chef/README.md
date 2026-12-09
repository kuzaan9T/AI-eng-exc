# AI Chef

Open challenge: my own AI app.

Don't know what to cook? Tell AI Chef what's in your kitchen, or just take a photo of your fridge, and it suggests 3 recipes you can make right now.

## Features

- **Ingredients in** - type them as chips, or upload a fridge/pantry photo and the AI picks out the ingredients (vision)
- **Recipes out** - 3 recipes that fit your diet, time and number of people, with steps, time, difficulty, calories and a chef's tip
- **What am I missing?** - every ingredient is marked as "have" or "need". The first recipe only uses what you have, the other two may add a few extras
- **Dish pictures** - each recipe gets a generated food photo
- **Read aloud** - a "cooking show host" voice reads the recipe so you can cook without touching your phone
- **Favorites** - save recipes you like
- **Shopping list** - add missing ingredients with one click, tick them off when you buy them

## AI used

| What | Model |
|---|---|
| recipes (structured JSON output) | gpt-4o-mini |
| fridge photo -> ingredients | gpt-4o-mini (vision) |
| dish pictures | gpt-image-2 |
| read aloud | gpt-4o-mini-tts with voice instructions |

Recipes use OpenAI structured outputs (a strict JSON schema), so the app always gets the same shape back. Pictures and audio are only made once per recipe and then reused.

## Setup

You need Node.js 20+ and MongoDB running locally.

```bash
cd task-7-ai-chef
npm install
cp .env.example .env    # add your OpenAI key
npm start
```

Open http://localhost:3000

## How it's built

```
src/server.js    express api + validation
src/ai.js        all the openai calls (recipes, photo, image, voice)
src/models.js    Recipe and ShoppingItem (MongoDB)
public/          the frontend (plain html/css/js)
media/           generated pictures and audio (not in git)
```

| Method | Route | |
|---|---|---|
| POST | `/api/detect` | `{ image }` (base64 photo) -> `{ ingredients }` |
| POST | `/api/recipes` | `{ ingredients, diet, maxTime, servings }` -> 3 recipes |
| POST | `/api/recipes/:id/image` | make (or get) the dish picture |
| POST | `/api/recipes/:id/audio` | make (or get) the read-aloud audio |
| PUT | `/api/recipes/:id/favorite` | `{ favorite: true/false }` |
| GET | `/api/favorites` | saved recipes |
| GET/POST | `/api/shopping` | list / add items (duplicates are skipped) |
| PATCH/DELETE | `/api/shopping/:id` | tick off / remove an item |
| DELETE | `/api/shopping` | clear bought items |

The photo gets shrunk in the browser to 1024px before it's uploaded, so big phone photos are fine.

## Cost

Roughly per search: recipes about $0.001, 3 dish pictures a few cents, read aloud about $0.01. Pictures and audio are cached, so opening the same recipe again is free.
