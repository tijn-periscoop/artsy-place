// Builds one page per project (project/<slug>.html) and 404.html from project.html and content/projects.json.
// Runs automatically on GitHub (.github/workflows/project-pages.yml) whenever the projects change.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const SITE = "https://tijnbakker.com";
const tpl = fs.readFileSync(path.join(root, "project.html"), "utf8");
const data = JSON.parse(fs.readFileSync(path.join(root, "content/projects.json"), "utf8"));
const projects = Array.isArray(data) ? data : data.projects || [];

// keep this the same as slugify() in app.js
const slugify = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b([a-z])[’'`´]/g, "$1-")
    .replace(/[’'`´]/g, "")
    .replace(/[×&+]/g, " x ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const abs = (u) => (!u ? "" : /^https?:/.test(u) ? u : SITE + (u.startsWith("/") ? u : "/" + u));

// pages in /project/ and the 404 page need absolute links to the site's own files
const fixPaths = (html) => html.replace(/(href|src)="(?!\/|https?:|#|data:)([^"]+)"/g, '$1="/$2"');

const setMeta = (html, attr, key, value) => {
  const re = new RegExp('(<meta ' + attr + '="' + key + '" content=")[^"]*(")');
  if (re.test(html)) return html.replace(re, (m, a, b) => a + esc(value) + b);
  return html.replace("</head>", '  <meta ' + attr + '="' + key + '" content="' + esc(value) + '">\n</head>');
};
const dropMeta = (html, key) => html.replace(new RegExp('\\n?\\s*<meta property="' + key + '"[^>]*>', "g"), "");

const outDir = path.join(root, "project");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const seen = new Set();
let count = 0;
for (const p of projects) {
  if (!p || !p.title) continue;
  const slug = slugify(p.title);
  if (!slug || seen.has(slug)) continue;
  seen.add(slug);

  const title = p.title + (p.tagline ? " – " + p.tagline : "") + " – Studio Bakker";
  const intro = (p.intro || []).find(Boolean) || "";
  const desc = intro ? intro.split(/(?<=[.!?])\s/)[0] : "Studio Bakker – " + p.title;
  const image = abs(p.hero || p.heroLink);
  const url = SITE + "/project/" + slug;

  let html = fixPaths(tpl);
  html = html.replace(/<title>[^<]*<\/title>/, "<title>" + esc(title) + "</title>");
  html = setMeta(html, "name", "description", desc);
  html = setMeta(html, "property", "og:title", title);
  html = setMeta(html, "property", "og:description", desc);
  html = setMeta(html, "property", "og:url", url);
  if (image) {
    html = dropMeta(html, "og:image:width");
    html = dropMeta(html, "og:image:height");
    html = setMeta(html, "property", "og:image", image);
    html = setMeta(html, "name", "twitter:image", image);
  }
  html = html.replace('<link rel="canonical"', '<link rel="x-old-canonical"');
  html = html.replace("</head>", '  <link rel="canonical" href="' + url + '">\n</head>');
  html = html.replace(/<body data-page="project"/, '<body data-page="project" data-slug="' + slug + '"');
  fs.writeFileSync(path.join(outDir, slug + ".html"), html);
  count++;
}

// 404.html: unknown addresses (e.g. a brand-new project before its page is built) still open as a project page
let notFound = fixPaths(tpl).replace("</head>", '  <meta name="robots" content="noindex">\n</head>');
fs.writeFileSync(path.join(root, "404.html"), notFound);

console.log("Built " + count + " project pages and 404.html");
