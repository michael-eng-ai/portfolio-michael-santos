// Builds public/resume/*.pdf from the markdown resumes in public/resume.
// Same content as the HTML/markdown resume — nothing is added or rewritten.
// Usage: node scripts/build-resume-pdf.mjs   (needs Chrome: set CHROME_BIN if not "google-chrome")
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "public", "resume");
const chrome = process.env.CHROME_BIN || "google-chrome";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) =>
  esc(s).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}">${u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>`)
    .replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');

function render(md) {
  const lines = md.split(/\r?\n/);
  let html = "";
  let list = null; // "ul"
  let sec = "";
  const closeList = () => { if (list) { html += "</ul>"; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); continue; }
    let m;
    if ((m = line.match(/^# (.+)/))) { closeList(); html += `<h1>${esc(m[1])}</h1>`; continue; }
    if ((m = line.match(/^## (.+)/))) { closeList(); sec = m[1]; html += `<h2>${esc(m[1])}</h2>`; continue; }
    if ((m = line.match(/^### (.+)/))) {
      closeList();
      const [company, role, dates] = m[1].split("|").map((x) => x.trim());
      html += `<h3><span><b>${esc(company)}</b>${role ? ` · ${esc(role)}` : ""}</span>${dates ? `<span class="d">${esc(dates)}</span>` : ""}</h3>`;
      continue;
    }
    if ((m = line.match(/^- (.+)/))) {
      if (!list) { html += `<ul>`; list = "ul"; }
      html += `<li>${inline(m[1])}</li>`;
      continue;
    }
    closeList();
    html += /^[A-Za-z].*\|/.test(line) && !html.includes("<h2>") ? `<p class="headline">${esc(line)}</p>` : `<p>${inline(line)}</p>`;
  }
  closeList();
  return html;
}

const css = `
@page { size: A4; margin: 14mm 15mm; }
* { box-sizing: border-box; }
body { font: 10pt/1.45 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111827; margin: 0; }
h1 { font-size: 22pt; margin: 0 0 2pt; letter-spacing: -0.02em; }
.headline { color: #1d4ed8; font-weight: 600; margin: 0 0 8pt; }
h2 { font-size: 10pt; text-transform: uppercase; letter-spacing: .14em; color: #1d4ed8; border-bottom: 1px solid #d1d5db; padding-bottom: 2pt; margin: 14pt 0 6pt; }
h3 { display: flex; justify-content: space-between; font-size: 10.5pt; margin: 8pt 0 2pt; font-weight: 500; }
h3 .d { color: #4b5563; font-weight: 400; }
ul { margin: 2pt 0 0; padding-left: 14pt; }
li { margin: 1.5pt 0; }
p { margin: 3pt 0; }
a { color: inherit; text-decoration: none; }
.contact { display: flex; flex-wrap: wrap; gap: 2pt 14pt; padding: 0; margin: 0 0 4pt; list-style: none; color: #374151; font-size: 9.5pt; }
.chips { display: flex; flex-wrap: wrap; gap: 4pt; padding: 0; list-style: none; margin: 0; }
.chips li { border: 1px solid #d1d5db; border-radius: 99px; padding: 1pt 8pt; margin: 0; font-size: 9pt; }
.projects { columns: 2; list-style: none; padding: 0; margin: 0; }
.projects li { break-inside: avoid; }
`;

for (const lang of ["en", "pt"]) {
  const src = path.join(dir, `michael-barbosa-santos-resume-${lang}.md`);
  let body = render(readFileSync(src, "utf8"));
  // Contact list (first <ul>) as inline row; stack list (second <ul>) as chips; projects (last) in 2 columns.
  let n = 0;
  body = body.replace(/<ul>/g, () => { n += 1; return n === 1 ? '<ul class="contact">' : n === 2 ? '<ul class="chips">' : n === 6 || n === 7 ? '<ul class="projects">' : "<ul>"; });
  const tmp = path.join(tmpdir(), `resume-${lang}.html`);
  mkdirSync(path.dirname(tmp), { recursive: true });
  writeFileSync(tmp, `<!doctype html><html lang="${lang === "pt" ? "pt-BR" : "en"}"><meta charset="utf-8"><title>Michael Barbosa Santos — ${lang === "pt" ? "Currículo" : "Resume"}</title><style>${css}</style><body>${body}</body></html>`);
  const out = path.join(dir, `michael-barbosa-santos-resume-${lang}.pdf`);
  execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${out}`, pathToFileURL(tmp).href], { stdio: "ignore" });
  console.log("wrote", path.relative(root, out));
}
