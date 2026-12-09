# AI Content Studio

Master project. Enter one or more topics and for each one it makes:

- an article, a summary and social posts (gpt-4o-mini, falls back to gpt-4o)
- a header image with dall-e-3 and a thumbnail with gpt-image-1 (each falls back to the other model, then gpt-image-2 since dall-e-3 and gpt-image-1 got retired on newer accounts)
- a narration of the summary with gpt-4o-mini-tts, you pick the voice and emotion (falls back to tts-1)

Everything gets saved to output/<topic>/ with an index.html page and a report.json, then zipped.

Failed requests get retried (rate limits / server errors), and if a model keeps failing it switches to the fallback. Only the article is required, if something else fails the rest still gets exported.

It also tracks cost and time for every step, and you can batch topics by separating them with commas (2 run at a time). There's a batch-report.json in output/ at the end.

To run: npm install, put your key in .env (see .env.example), then npm start

Files:
- index.js - asks for input, runs the batch, prints the report
- lib/content.js - article, summary, social posts
- lib/images.js - header and thumbnail
- lib/audio.js - narration
- lib/resilience.js - retry + fallback
- lib/tracker.js - cost and timing
- lib/export.js - saves files, html page and zip
