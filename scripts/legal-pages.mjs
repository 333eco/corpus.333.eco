#!/usr/bin/env node
// A service's own /terms and /privacy, rendered from ITS legal/<doc>.md (/build Default 24; legal L90, founder 2026-11-28: "Publish
// the legal drafts"). Vendored into each service with md-to-html.mjs (legal.333.eco's own renderer, byte for byte), so the page a
// service serves and the text legal.333.eco checks it against are read by the SAME code. This file is byte-identical everywhere;
// ⛔ never edit it in a service: change it here, then vendor again (legal.333.eco scripts/vendor-pages.mjs).
//
//   node scripts/legal-pages.mjs --host <host> --pages <dir> [--docs terms,privacy] [--css <href>]
//        writes <dir>/<doc>/index.html, a standalone page (a static site, or files a server sends as they are). With --css, the page
//        links that stylesheet instead of carrying its own <style> (a site whose CSP refuses inline styles), and the stylesheet is
//        written to <dir>/legal-pages.css when <href> ends with that name.
//   node scripts/legal-pages.mjs --host <host> --module <file.mjs> [--docs terms,privacy]
//        writes an ES module exporting LEGAL = { <doc>: { title, html } }: the fragment (the draft band, the AI line, the text, the
//        link to every version) for a server to wrap in its own page shell.
//   --script <src> (repeatable) and --beacon <token>: the page counts visits as the site's other pages do, so a privacy policy that says
//        "every page" stays true of these pages too: the site's own script (`--script /analytics.js`), or Cloudflare Web Analytics with
//        the site's token (`--beacon`, for a site that loads it inline). Neither adds a word to the text.
//   add --check to either: compare with what is on disk instead of writing (exit 1 on drift: a hand edit or a stale render).
// Every run also checks its own output the way legal.333.eco's release will: each piece of the markdown (a paragraph, a list item, a
// table cell) must be found in the rendered page's text, and a planted one-word change must NOT be (the control). Exit 1 otherwise.
//
// The frame's words are the ruled ones, read from legal/clauses.json (vendored by legal.333.eco scripts/vendor-clauses.mjs): the
// draft band (its host variant where one exists) and the AI line. Node built-ins only.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// Beside this file in a service (vendored); in legal.333.eco itself, its own src/ (where the release reads it from).
const RENDERER = existsSync(join(HERE, "md-to-html.mjs")) ? join(HERE, "md-to-html.mjs") : join(HERE, "..", "src", "md-to-html.mjs");
const { mdToHtml, mdToText, stripFrontmatter } = await import(pathToFileURL(RENDERER).href);

const args = process.argv.slice(2);
const argOf = (f) => { const i = args.indexOf(f); return i === -1 ? null : args[i + 1]; };
const die = (s) => { console.error(`legal-pages: ${s}`); process.exit(1); };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ── legal.333.eco's comparison (its scripts/lib.mjs docPieces · pageText · key · missingFromServed), so a page that passes here
//    passes there. ⚠️ Kept equal to lib.mjs by legal.333.eco's test/legal-pages.test.mjs, never by memory.
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", reg: "®", trade: "™", hellip: "…" };
const norm = (s) => s.replace(/\s+/g, " ").trim();
export function pageText(html) {
    return norm(html
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<\/?(p|div|h[1-6]|li|ul|ol|tr|td|th|table|thead|tbody|br|section|article|header|footer|main|nav|blockquote)\b[^>]*>/gi, " ")
        .replace(/<[^>]+>/g, "")
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&([a-z]+);/gi, (e, n) => ENT[n.toLowerCase()] ?? e));
}
export function docPieces(md) {
    const pieces = [];
    for (const block of md.split(/\n\s*\n/)) {
        let para = [];
        const flush = () => { if (para.length) pieces.push(para.join(" ")); para = []; };
        for (const l of block.split("\n").filter((x) => x.trim())) {
            if (l.trim().startsWith("|")) { flush(); if (!/^\s*\|[\s|:-]+\|\s*$/.test(l)) pieces.push(...l.trim().replace(/^\||\|$/g, "").split("|")); }
            else if (/^\s*([-*]|\d+\.)\s/.test(l)) { flush(); pieces.push(l.replace(/^\s*([-*]|\d+\.)\s+/, "")); }
            else para.push(l);
        }
        flush();
    }
    return pieces;
}
export const key = (t) => t.replace(/[\s_*`#]+/g, "");
export function missingFromServed(md, html) {
    const pageKey = key(pageText(html));
    return docPieces(md).map((x) => norm(mdToText(x.trim()))).filter((l) => l.length > 0).filter((l) => !pageKey.includes(key(l)));
}

// ── the frame ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function clauseOf(clauses, id, host) {
    const w = clauses.wordings?.[`${id}@${host}`] ?? clauses.wordings?.[id];
    if (!w?.text) throw new Error(`legal/clauses.json has no ${id}: vendor the clauses (legal.333.eco scripts/vendor-clauses.mjs)`);
    return w.text;
}
const titleOf = (md) => (/^# (.+)$/m.exec(md)?.[1] ?? "").trim();

/** The fragment a page shows: the band, the AI line, the text, then ONE line outside the text naming every version of it. */
export function fragment({ host, doc, md, clauses }) {
    // ⭐ `email_off`: Cloudflare's Email Obfuscation rewrites every address on a page it proxies into "[email protected]" + a script, so
    //   the contact line was not on explorer.333.eco's served page and the release refused it (2026-11-28). A legal page shows its
    //   addresses as written. The markers are HTML comments: no reader sees them, and the release's comparison drops comments.
    return `<!--email_off-->\n<p class="draft-band" role="note">${esc(clauseOf(clauses, "draft-banner/en", host))}</p>\n`
        + `<p class="ai-line">${esc(clauseOf(clauses, "ai-disclosure/en", host))}</p>\n`
        + `<article class="legal-text">\n${mdToHtml(stripFrontmatter(md))}\n</article>\n`
        + `<p class="legal-versions"><a href="https://legal.333.eco/${esc(host)}/${esc(doc)}/">Every version of this document, timestamped</a></p>\n<!--/email_off-->\n`;
}

export const CSS = `:root{color-scheme:light dark;--bg:#fffdf8;--ink:#1d1b16;--dim:#5d574b;--line:#e4ddcc;--band:#fff3cd;--band-ink:#5c4400;--link:#5b3fa0}
@media (prefers-color-scheme:dark){:root{--bg:#15130f;--ink:#efe9dc;--dim:#b3aa98;--line:#3a352b;--band:#3a2f0b;--band-ink:#f6dc8c;--link:#c6b2ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Khmer",sans-serif}
main{max-width:44rem;margin:0 auto;padding:24px 16px 64px}a{color:var(--link)}.crumb{margin:0 0 16px;font-size:14px}.crumb a{text-decoration:none}
.draft-band{background:var(--band);color:var(--band-ink);border-radius:10px;padding:10px 14px;font-size:14px;margin:0 0 8px}
.ai-line{color:var(--dim);font-size:14px;margin:0 0 24px}h1{font-size:28px;line-height:1.25;margin:0 0 8px}h2{font-size:20px;margin:32px 0 8px}h3{font-size:17px;margin:24px 0 6px}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:15px}th,td{border:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}
@media (max-width:560px){table,thead,tbody,tr,th,td{display:block}thead{display:none}td{border-width:0 0 1px}tr{border:1px solid var(--line);border-radius:8px;margin:0 0 10px}}
code{font-size:.92em;overflow-wrap:anywhere}li{margin:4px 0}.legal-versions{margin:32px 0 0;padding-top:16px;border-top:1px solid var(--line);font-size:14px}
.crumb a,.legal-versions a{display:inline-block;min-height:24px;line-height:24px}
`;

/** A standalone page around the fragment. */
export function page({ host, doc, md, clauses, css, scripts = [], beacon = null }) {
    const title = titleOf(md) || doc;
    const style = css ? `<link rel="stylesheet" href="${esc(css)}">` : `<style>\n${CSS}</style>`;
    const counts = scripts.map((s) => `<script src="${esc(s)}" defer></script>\n`).join("")
        + (beacon ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${esc(beacon)}"}'></script>\n` : "");
    return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n`
        + `<title>${esc(title)} · ${esc(host)}</title>\n<meta name="description" content="${esc(`${title} for ${host}. ${clauseOf(clauses, "draft-banner/en", host)}`)}">\n`
        + `<link rel="canonical" href="https://${esc(host)}/${esc(doc)}/">\n${style}\n${counts}</head>\n<body>\n<main class="legal">\n`
        + `<p class="crumb"><a href="/">${esc(host)}</a></p>\n${fragment({ host, doc, md, clauses })}</main>\n</body>\n</html>\n`;
}

/** The self-check: nothing of the markdown missing from what was rendered, and a planted change seen (else the check sees nothing). */
export function selfCheck(md, html) {
    const missing = missingFromServed(md, html);
    const pieces = docPieces(md).map((x) => x.trim()).filter((x) => /[a-z]{4,}/i.test(x));
    const target = pieces.find((p) => / [a-z]{4,} /i.test(p)) ?? pieces[0];
    const word = target ? / ([a-z]{4,}) /i.exec(target)?.[1] : null;
    const planted = word ? md.replace(target, target.replace(` ${word} `, ` ${word}x `)) : md;
    const seen = planted !== md && missingFromServed(planted, html).length > 0;
    return { missing, controlSeen: seen };
}

// ── the command ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Run as a command, compared by REAL path: through a symlinked path (macOS /var → /private/var) a plain comparison failed and the
// command did nothing and exited 0 (found by the L90 server leg, 2026-11-28).
const isMain = (() => { try { return !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
    const host = argOf("--host"), pagesDir = argOf("--pages"), moduleFile = argOf("--module"), css = argOf("--css"), beacon = argOf("--beacon");
    const scripts = args.flatMap((a, i) => (a === "--script" && args[i + 1] ? [args[i + 1]] : []));
    if (beacon && !/^[0-9a-f]{32}$/.test(beacon)) die("--beacon <token> is a Cloudflare Web Analytics token: 32 hex characters");
    if (scripts.some((s) => !/^\/[A-Za-z0-9._\/-]+\.js$/.test(s))) die("--script <src> is the site's own script, a path such as /analytics.js");
    const docs = (argOf("--docs") ?? "terms,privacy").split(",").filter(Boolean), check = args.includes("--check");
    if (!host || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) die("--host <host> is required (for example sign.333.eco)");
    if (!pagesDir === !moduleFile) die("give exactly one of --pages <dir> or --module <file.mjs>");
    const root = resolve(HERE, "..");
    const clausesPath = join(root, "legal", "clauses.json");
    if (!existsSync(clausesPath)) die("legal/clauses.json is missing: vendor it first (legal.333.eco: node scripts/vendor-clauses.mjs <this repo>)");
    const clauses = JSON.parse(readFileSync(clausesPath, "utf8"));
    const outs = [], problems = [];
    const mods = {};
    for (const doc of docs) {
        const mdPath = join(root, "legal", `${doc}.md`);
        if (!existsSync(mdPath)) die(`legal/${doc}.md is missing`);
        const md = readFileSync(mdPath, "utf8");
        if (!/^# .+\n\n(Draft|Version) of \d{1,2} [A-Z][a-z]+ \d{4}\.\n/.test(md)) problems.push(`legal/${doc}.md: line 1 "# <Title>", line 2 blank, line 3 "Draft of D Month YYYY."`);
        const html = pagesDir ? page({ host, doc, md, clauses, css, scripts, beacon }) : fragment({ host, doc, md, clauses });
        const { missing, controlSeen } = selfCheck(md, html);
        if (missing.length) problems.push(`${doc}: ${missing.length} piece(s) of the text not on the page, first: ${missing[0].slice(0, 90)}`);
        if (!controlSeen) problems.push(`${doc}: the control failed (a planted change was not seen), so this check sees nothing`);
        if (pagesDir) outs.push([join(root, pagesDir, doc, "index.html"), html]);
        else mods[doc] = { title: titleOf(md), html };
    }
    if (pagesDir && css && css.endsWith("/legal-pages.css")) outs.push([join(root, pagesDir, "legal-pages.css"), CSS]);
    if (moduleFile) outs.push([join(root, moduleFile), `// Generated by scripts/legal-pages.mjs from legal/. ⛔ Do not edit: change the markdown and run it again.\nexport const LEGAL = ${JSON.stringify(mods, null, 1)};\n`]);
    for (const [path, body] of outs) {
        if (check) { if (!existsSync(path) || readFileSync(path, "utf8") !== body) problems.push(`${path.slice(root.length + 1)} has drifted from legal/: run node scripts/legal-pages.mjs without --check`); }
        else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body); console.log(`wrote ${path.slice(root.length + 1)}`); }
    }
    if (problems.length) { for (const p of problems) console.error(`✗ ${p}`); process.exit(1); }
    console.log(`✓ ${host}: ${docs.join(", ")} — every piece of the text is on its page; the planted change was seen${check ? "; nothing drifted" : ""}`);
}
