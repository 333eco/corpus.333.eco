#!/usr/bin/env node
// Builds the library's web pages into public/site/, from the pinned index that sync.mjs just copied and the sources in site/ and
// ../legal/privacy.md. Run by `npm run sync`, so every index release refreshes the shelf.
//
//   node scripts/build-site.mjs            build
//   node scripts/build-site.mjs --check    fail if public/site/ was built from another index or another source
//
// ⭐ THE PAGE CANNOT DISAGREE WITH WHAT THE SERVER SERVES: both come from public/corpus.json. The papers the index holds back are listed
// too, marked, with their title, date and address read from the paper's own front matter in its public repository, as explorer.333.eco
// does. ⛔ Never the reason one is held. ⛔ A held paper that can't be read stops the build: a silent gap would read as "there is none".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fragment, selfCheck } from "../../scripts/legal-pages.mjs";
import { SHELVES, cardOf, factsOf, isoDate, newestFirst, ownPage, shelfOf } from "../../src/reader/papers.mjs";
import { renderPaper } from "../../src/reader/render.mjs";
import { READ } from "../../src/reader/words.mjs";
import { checkAll } from "../../scripts/reader-words.mjs";
import { ORIGIN, home, onShelf, page, readPaper, searchEmpty } from "../site/templates.mjs";
import { WORDS } from "../site/words.mjs";

const BASE = resolve(dirname(fileURLToPath(import.meta.url)), ".."), REPO = resolve(BASE, ".."), SITE = join(BASE, "site"), OUT = join(BASE, "public", "site");
const die = (m) => { console.error(`build-site: ${m}`); process.exit(1); };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])).filter((f) => !/\/\./.test(f)).sort();

const indexBytes = readFileSync(join(BASE, "public", "corpus.json")), indexSha = sha(indexBytes);
const READER = join(REPO, "reader"), PARTS = join(REPO, "src", "reader");
const SOURCES = [...walk(SITE), ...walk(READER), ...walk(PARTS), join(REPO, "src", "search.mjs"), join(REPO, "scripts", "reader-words.mjs"), join(REPO, "legal", "privacy.md"), join(REPO, "legal", "clauses.json"), join(REPO, "scripts", "legal-pages.mjs"), join(REPO, "scripts", "md-to-html.mjs"), fileURLToPath(import.meta.url)];
const sourceSha = sha(SOURCES.map((f) => sha(readFileSync(f))).join("\n"));

/* ---- the gates: what no page may say ---- */
const BARRED = [
    [/(match|same as|equal)\w* (its|the) fingerprint/i, "no served text equals its fingerprint"], [/\b\d+ (papers|documents|essays|pieces|letters)\b/i, "never a number of papers"],
    [/visits are counted/i, "this page counts none"], [/\bsign[\s-]?in\b/i, "never 'sign in'"], [/\bthe estate\b/i, "not public copy"], [/\b(verified|proven|trusted|peer-reviewed)\b/i, "a claim no check makes"],
    [/\b(most read|popular|featured|trending)\b/i, "never a ranking"], [/min(ute)? read|continue reading/i, "never a reading meter"], [/\b(claude|gpt|gemini|grok|llama)-?\d/i, "no model is named"]
];
const BOOK_LINK = /book\.thonly\.org|(?:github\.com|raw\.githubusercontent\.com)\/thonly\/(?:two-singularities|silicon-simile|the-calculus-of-moments|the-river-that-reverses|the-seventh-of-january)\b/i; // build-index.mjs, the same gate
/** What a paper says is its author's business: its text, its name and its headings are not this site's words. */
const THEIRS = /<article class="txt"[^>]*>.*?<\/article>|<section class="cover .*?<\/section>|<ul class="toc".*?<\/ul>|<p class="cite".*?<\/button>|<title>.*?<\/title>|<a href="https:[^"]*">[\w.]+\/[\w./-]*<\/a>/gs;
export function problems(html) {
    const own = html.replace(THEIRS, "").replace(/<svg.*?<\/svg>/gs, "").replace(/<(a class="b |li><a ).*?<\/a>/gs, "").replace(/<a class="tag".*?<\/a>/gs, "").replace(/<article class="legal-text">.*?<\/article>/gs, "").replace(/<[^>]+>/g, " ");
    const out = BARRED.filter(([re]) => re.test(own)).map(([re, why]) => `${why}: "${re.exec(own)[0]}"`);
    if (BOOK_LINK.test(html)) out.push("a link to the books (MA A413)");
    if (/(?:src|srcset)="https?:|<link rel="(?:stylesheet|preload|icon|manifest)"[^>]*href="https?:|@import|url\(["']?https?:/i.test(html)) out.push("a file from outside");
    if (/<script(?![^>]*\ssrc=")|<style|\son[a-z]+="/i.test(html)) out.push("an inline script or style block, which the page's own policy refuses");
    for (const t of ["div", "section", "ul", "form", "a"]) if (html.split(`<${t}`).length - html.split(new RegExp(`<${t}[a-z]`)).length !== html.split(`</${t}>`).length - 1) out.push(`unbalanced <${t}>`);
    return out;
}
// The gate is seen to fail before it is believed.
for (const bad of ["<p>It matches its fingerprint</p>", "<p>155 papers</p>", "<p>Visits are counted.</p>", "<p>A verified paper</p>", '<img src="https://x.example/a.png">', "<script>1</script>", "<div>", '<a href="https://book.thonly.org/">x</a>'])
    if (!problems(bad).length) die(`the gate missed a planted fault: ${bad}`);
if (problems("<div><p>Papers you can check for yourself</p></div>").length) die("the gate refuses a clean page");

if (process.argv.includes("--check")) {
    const f = join(OUT, "site.json");
    if (!existsSync(f)) die("public/site/ is missing. Run: npm run sync");
    const s = JSON.parse(readFileSync(f, "utf8"));
    if (s.index !== indexSha) die("the pages were built from another index than public/corpus.json. Run: npm run sync");
    if (s.source !== sourceSha) die("site/ or legal/privacy.md changed since the pages were built. Run: npm run sync");
    for (const [path, x] of Object.entries(s.files)) if (!existsSync(join(BASE, "public", x.file)) || sha(readFileSync(join(BASE, "public", x.file))) !== x.sha) die(`${path} is not the file that was built. Run: npm run sync`);
    console.log(`build-site: ${Object.keys(s.files).length} files match the index and the sources`);
    process.exit(0);
}

/* ---- the papers ---- */
const index = JSON.parse(indexBytes), papers = index.documents.map(cardOf);

const bases = new Map();
for (const { repo, path, provenance: { source_url: u } } of index.documents) if (u?.endsWith(path)) bases.set(repo, u.slice(0, u.length - path.length));
/* A paper that isn't archived yet is not in the index, and an assistant isn't given it. Its text is public and timestamped, so a person can
   read it here (founder 2026-12-24): drawn from its public file, with only the facts that file and its proof show. */
const read = async (g, u, as) => {
    for (let i = 0; i < 4; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1500 * i));
        const got = await fetch(u, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r[as]() : undefined)).catch(() => undefined);
        if (got !== undefined) return got;
    }
    die(`${g}: ${u} could not be read`);
};
const OPEN = { "CC0-1.0": { id: "CC0-1.0", attribution_required: false }, "CC-BY (author-voice essay)": { id: "CC-BY-4.0", attribution_required: true } }; // build-index.mjs, the licence gate
const heldDocs = await Promise.all((index.manifest?.held_documents ?? []).map(async (x) => {
    const base = bases.get(x.repo) ?? die(`${x.slug}: no public address for ${x.repo}`), u = base + x.path;
    const [file, proof] = await Promise.all([read(x.slug, u, "arrayBuffer").then(Buffer.from), read(x.slug, `${u}.ots`, "arrayBuffer").then(Buffer.from)]);
    const text = file.toString("utf8"), m = /^---\n([\s\S]*?)\n---\n?/.exec(text) ?? die(`${x.slug}: no front matter`);
    const get = (k) => (new RegExp(`^${k}:\\s*(.*)$`, "m").exec(m[1])?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").replace(/\\"/g, '"');
    for (const k of ["title", "authors", "date", "status", "venue"]) if (!get(k)) die(`${x.slug}: no ${k}`);
    const print = sha(file), stamped = proof.includes(Buffer.from(print, "hex")) && proof.includes(Buffer.from("0588960d73d71901", "hex")); // this exact file, in a Bitcoin block
    const body = text.slice(m[0].length).trim();
    return { slug: x.slug, repo: x.repo, path: x.path, genre: x.path.split("/")[0], title: get("title"), subtitle: get("subtitle") || null, authors: get("authors"), date: get("date"), status: get("status"), words: body.split(/\s+/).length, text: body,
        licence: OPEN[get("license")] ?? die(`${x.slug}: no open license`), provenance: { sha256: print, canonical_url: ownPage(get("venue").split(/\s/)[0], x.slug), opentimestamps: stamped },
        src: u.replace(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\//, "https://github.com/$1/blob/$2/") };
}));
papers.push(...heldDocs.map((d) => ({ ...cardOf(d), h: 1 })));
newestFirst(papers);
if (new Set(papers.map((p) => p.g)).size !== papers.length) die("a paper is on the shelf twice");
for (const s of SHELVES) if (!papers.some((p) => p.s === s)) die(`the shelf "${s}" is empty`);

/* ---- the files ---- */
rmSync(OUT, { recursive: true, force: true });
const files = {}, FOREVER = "public, max-age=31536000, immutable", PAGE = "public, max-age=0, must-revalidate", DAY = "public, max-age=86400";
const TYPE = { css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", woff2: "font/woff2", html: "text/html; charset=utf-8", txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8", webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml", ico: "image/x-icon" };
const put = (path, name, body, cache) => {
    const f = join(OUT, name), b = Buffer.from(body);
    mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b);
    files[path] = { file: `site/${name}`, type: TYPE[name.split(".").pop()], cache, sha: sha(b) };
    return path;
};
const hashed = (dir, name, body) => { const n = name.replace(/(\.\w+)$/, `.${sha(body).slice(0, 10)}$1`); return put(`/${dir}${n}`, dir + n, body, FOREVER); };

const FONTS = [join(SITE, "fonts"), join(READER, "fonts")].flatMap((d) => readdirSync(d).filter((x) => x.endsWith(".woff2")).map((f) => [f, join(d, f)]));
let css = readFileSync(join(SITE, "library.css"), "utf8"), readcss = readFileSync(join(READER, "reader.css"), "utf8");
for (const [f, at] of FONTS) {
    if (!css.includes(`url(/fonts/${f})`) && !readcss.includes(`url(/fonts/${f})`)) die(`${f} is used by no page`);
    const to = `url(${hashed("fonts/", f, readFileSync(at))})`;
    css = css.replaceAll(`url(/fonts/${f})`, to); readcss = readcss.replaceAll(`url(/fonts/${f})`, to);
}
if (/url\((?!\/fonts\/[\w-]+\.[0-9a-f]{10}\.woff2\))/.test(css + readcss)) die("a stylesheet names a file that was not built");
// The shelf and the open paper behave as they do in a chat: the same files, joined to each page's own.
const js = (f) => readFileSync(join(READER, f), "utf8"), locate = readFileSync(join(PARTS, "find.mjs"), "utf8").replace(/^export /gm, "");
if (/^import /m.test(locate)) die("src/reader/find.mjs has an import, and the page can't follow it");
const names = { css: hashed("", "library.css", css), readcss: hashed("", "reader.css", readcss), app: hashed("", "app.js", js("shelf.js") + readFileSync(join(SITE, "app.js"), "utf8")), read: hashed("", "read.js", locate + js("live.js") + js("web.js")), head: hashed("", "head.js", readFileSync(join(SITE, "head.js"))) };

const md = readFileSync(join(REPO, "legal", "privacy.md"), "utf8"), clauses = JSON.parse(readFileSync(join(REPO, "legal", "clauses.json"), "utf8"));
const policy = `<div class="legal" lang="en">${fragment({ host: "corpus.333.eco", doc: "privacy", md, clauses })}</div>`;
const PAGES = [], differ = checkAll([...index.documents, ...heldDocs]); // every word, sign, list number and link of every paper, compared with its source
// A star left in the text may be the author's own (a footnote's), so it is told and never stops a paper from going out.
const stars = differ.filter((m) => / a star that /.test(m)), wrong = differ.filter((m) => !stars.includes(m));
for (const m of stars) console.warn(`build-site: look at ${m}`);
if (wrong.length) die(`the reader would not show ${wrong.length} thing(s) as written:\n  ${wrong.slice(0, 5).join("\n  ")}`);
const facts = [...index.documents.map((d) => [d, factsOf(d)]), ...heldDocs.map((d) => [d, { ...factsOf(d), h: 1, src: d.src }])];
for (const lang of ["en", "km"]) {
    const t = WORDS[lang], at = lang === "km" ? "/km" : "";
    const add = (path, name, o) => {
        const body = page({ lang, files: names, ...o }), bad = problems(body);
        if (bad.length) die(`${name}.${lang}: ${bad.join(" · ")}`);
        put(at + path, `pages/${name}.${lang}.html`, body, PAGE);
        if (o.path && !o.own) PAGES.push([lang, o.path]); // an open paper is left to its own page, where search engines should find it
    };
    add("/", "home", { path: "/", main: home(papers, lang) });
    for (const s of SHELVES) add(`/shelf/${s}`, `shelf-${s}`, { path: `/shelf/${s}`, title: t.sh[s][0], about: t.sh[s][1], main: onShelf(papers, lang, s) });
    add("/search", "search", { path: null, twin: "/search", title: t.find, main: searchEmpty(lang) });
    for (const [d, p] of facts) add(`/read/${p.g}`, `read/${p.g}`, { path: `/read/${p.g}`, own: p.u, title: p.t, about: p.n ?? `${t.sh[p.s][0]}.`, main: readPaper(p, lang, renderPaper(d.text, { home: p.u, title: p.t, wide: READ[lang].wide })) });
    // The policy is in English on both sides; the English address is the one search engines are given.
    add("/privacy", "privacy", { path: lang === "en" ? "/privacy" : null, twin: "/privacy", title: t.fl.privacy, about: "What this site keeps about you, and who else handles it.", main: policy });
}
const legal = selfCheck(md, readFileSync(join(OUT, "pages/privacy.en.html"), "utf8"));
if (legal.missing.length || !legal.controlSeen) die(`the privacy page is missing ${legal.missing.length} piece(s) of legal/privacy.md, control seen: ${legal.controlSeen}`);

const url = (lang, p) => ORIGIN + (lang === "km" ? "/km" : "") + p;
put("/sitemap.xml", "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${PAGES.map(([l, p]) => `<url><loc>${url(l, p)}</loc>${p === "/privacy" ? "" : ["en", "km"].map((x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${url(x, p)}"/>`).join("")}</url>`).join("\n")}\n</urlset>\n`, DAY);
put("/robots.txt", "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`, DAY);
const en = WORDS.en;
put("/llms.txt", "llms.txt", `# The Corpus\n\n> ${en.lede}\n\n${en.askp} ${en.free}\n\n- MCP server (Streamable HTTP): ${ORIGIN}/mcp\n- Claude Code: \`claude mcp add --transport http corpus ${ORIGIN}/mcp\`\n- On your own computer: \`npx @333eco/corpus\`. ${en.own2}\n- The server describing itself, as JSON: ${ORIGIN}/about.json\n- Every paper's fingerprint, license and address, as JSON: ${ORIGIN}/provenance.json\n- What the index holds, leaves out and is waiting on, as JSON: ${ORIGIN}/manifest.json\n- ${en.tools}: https://thonly.org/research/mcp\n\n## ${en.shelves}\n\n${SHELVES.map((s) => `- [${en.sh[s][0]}](${ORIGIN}/shelf/${s}): ${en.sh[s][1]}`).join("\n")}\n\n## ${en.check}\n\n${en.ck.map(([a, b]) => `- ${a} ${b}`).join("\n")}\n- ${en.ckb}: https://explorer.333.eco/corpus\n\n${en.lim[0]} ${en.lim[1]}\n`, DAY);
put("/site.webmanifest", "site.webmanifest", JSON.stringify({ name: "The Corpus", short_name: "The Corpus", start_url: "/", display: "browser", background_color: "#fbf8ff", theme_color: "#fbf8ff", icons: [192, 512].map((n) => ({ src: n === 192 ? "/icon-192.png" : "/page-512.png", sizes: `${n}x${n}`, type: "image/png" })) }), DAY);
// Drawn once and kept in git, so they are listed, not copied. The page wears the logo of THonly, which keeps these papers;
// /favicon.svg and /icon-512.png stay the MCP server's icon, which its registry entry names.
for (const f of ["icon.svg", "favicon.ico", "favicon-96x96.png", "apple-touch-icon.png", "icon-192.png", "page-512.png", "og-en.png", "og-km.png"]) {
    if (!existsSync(join(BASE, "public", f))) die(`public/${f} is missing`);
    files[`/${f}`] = { file: f, type: TYPE[f.split(".").pop()], cache: DAY, sha: sha(readFileSync(join(BASE, "public", f))) };
}
writeFileSync(join(OUT, "site.json"), JSON.stringify({ index: indexSha, source: sourceSha, version: index.package_version, names, files, papers }));
// The page says no outside reader has reviewed these papers. "published" is what a paper is called once one has.
const reviewed = index.documents.filter((d) => d.status === "published").map((d) => d.slug);
if (reviewed.length) console.warn(`build-site: ⚠️ ${reviewed.join(", ")} now "published", so a person has reviewed it: change "No outside reader has reviewed these papers yet" (site/words.mjs, lim, both languages)`);
console.log(`build-site: ${Object.keys(files).length} files, ${papers.length} papers on the shelf (${heldDocs.length} not archived yet), from @333eco/corpus@${index.package_version}`);
