import fs from "node:fs";
import path from "node:path";
import { ZipArchive } from "archiver";

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function makeHtml(suite) {
  const { topic, article, summary, social, files } = suite;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(topic)}</title>
<style>
  body { font-family: sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; line-height: 1.5; }
  img { max-width: 100%; border-radius: 6px; }
  .thumb { width: 160px; }
  pre { white-space: pre-wrap; font-family: inherit; }
  .box { background: #f4f4f4; padding: 12px; border-radius: 6px; margin-bottom: 10px; }
</style>
</head>
<body>
  ${files.header ? `<img src="header.png" alt="header">` : ""}
  <h1>${escapeHtml(topic)}</h1>
  ${files.thumbnail ? `<img class="thumb" src="thumbnail.png" alt="thumbnail">` : ""}

  ${files.narration ? `<h2>Listen</h2><audio controls src="narration.mp3"></audio>` : ""}

  ${summary ? `<h2>Summary</h2><p>${escapeHtml(summary)}</p>` : ""}

  <h2>Article</h2>
  <pre>${escapeHtml(article)}</pre>

  ${
    social
      ? `<h2>Social posts</h2>` +
        Object.entries(social)
          .map(([k, v]) => `<div class="box"><b>${escapeHtml(k)}</b><p>${escapeHtml(v)}</p></div>`)
          .join("")
      : ""
  }

  <h2>Report</h2>
  <p>Total cost: $${suite.report.total_cost.toFixed(4)} | Time: ${suite.report.total_seconds}s</p>
</body>
</html>`;
}

function zipFolder(dir) {
  return new Promise((resolve, reject) => {
    const zipPath = `${dir}.zip`;
    const out = fs.createWriteStream(zipPath);
    const archive = new ZipArchive();
    out.on("close", () => resolve(zipPath));
    archive.on("error", reject);
    archive.pipe(out);
    archive.directory(dir, false);
    archive.finalize();
  });
}

// writes everything into one folder + a zip
export async function exportSuite(dir, suite) {
  fs.mkdirSync(dir, { recursive: true });
  const files = {};

  fs.writeFileSync(path.join(dir, "article.md"), suite.article);
  files.article = "article.md";

  if (suite.summary) {
    fs.writeFileSync(path.join(dir, "summary.txt"), suite.summary);
    files.summary = "summary.txt";
  }
  if (suite.social) {
    fs.writeFileSync(path.join(dir, "social.json"), JSON.stringify(suite.social, null, 2));
    files.social = "social.json";
  }
  if (suite.header) {
    fs.writeFileSync(path.join(dir, "header.png"), suite.header);
    files.header = "header.png";
  }
  if (suite.thumbnail) {
    fs.writeFileSync(path.join(dir, "thumbnail.png"), suite.thumbnail);
    files.thumbnail = "thumbnail.png";
  }
  if (suite.narration) {
    fs.writeFileSync(path.join(dir, "narration.mp3"), suite.narration);
    files.narration = "narration.mp3";
  }

  suite.files = files;
  fs.writeFileSync(path.join(dir, "report.json"), JSON.stringify({ ...suite.report, files }, null, 2));
  fs.writeFileSync(path.join(dir, "index.html"), makeHtml(suite));

  return zipFolder(dir);
}
