#!/usr/bin/env node
// Does the reader show every word of every paper? Compares what src/reader/render.mjs draws with the source, by a path of its own.
//   node scripts/reader-words.mjs [corpus.json]      (default dist/corpus.json; also run by the site's build)
//
// Three comparisons, each in order from the first word to the last: the words and numbers (a list's own numbers included, which a
// check that only strips tags can't see); every other sign, except the ones Markdown itself uses; and the addresses links go to.
// ⭐ It is seen to fail first, on papers broken on purpose.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { renderPaper, wordsOf } from "../src/reader/render.mjs";

const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The source with its Markdown read away: no shared code with the renderer on purpose. */
function source(text, title) {
    const urls = [], out = []; let fenced = null, seenHead = false;
    for (const l of text.split("\n")) {
        const f = /^\s*(?:>\s?)*(`{3,}|~{3,})(.*)$/.exec(l);
        if (fenced ? f && f[1].startsWith(fenced) && !f[2].trim() : f) { fenced = fenced ? null : f[1]; continue; }
        if (fenced) { out.push(l); continue; }
        if (/^\s*\|[\s:|-]+\|?\s*$/.test(l)) continue;
        const h = /^#{1,6}\s+(.*)$/.exec(l); if (h && !seenHead) { seenHead = true; if (/^#\s/.test(l) && bare(h[1]) === bare(title)) continue; }
        // Code is put aside so that a bracket or a star inside it is read as itself.
        const code = [], hide = l.replace(/(`+)(.+?)\1/g, (_, q, c) => `\ue000${code.push(c) - 1}\ue001`);
        out.push(hide.replace(/\]\(((?:[^()\s]|\([^()\s]*\))+)\)|<((?:https?:|mailto:)[^\s<>]+)>/g, (_, u, v) => { urls.push(u ?? v); return v ?? "]"; }).replace(/<\/?su[bp]>/g, "").replace(/(?<=[\p{L}\p{N}])\*+(?=[\p{L}\p{N}])/gu, "").replace(/\ue000(\d+)\ue001/g, (_, i) => code[i]));
    }
    return { text: out.join("\n"), urls };
}
const tokens = (s) => s.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [], signs = (s) => s.replace(/[\p{L}\p{M}\p{N}\s*_`#>|\\~+\-[\]().<]/gu, "");
const firstGap = (a, b) => { let i = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++; return i === a.length && i === b.length ? -1 : i; };

export function check(doc, draw = renderPaper) {
    const home = `https://${doc.provenance.canonical_url.replace(/^https?:\/\//, "")}`, got = draw(doc.text, { home, title: doc.title }), want = source(doc.text, doc.title), out = [];
    const shown = wordsOf(got.html.replace(/<li value="(\d+)">/g, "<li>$1. ")), a = tokens(want.text), b = tokens(shown), i = firstGap(a, b);
    if (i !== -1) out.push(`words part at ${i}: wrote "${a.slice(Math.max(0, i - 4), i + 5).join(" ")}", shows "${b.slice(Math.max(0, i - 4), i + 5).join(" ")}"`);
    const x = signs(want.text), y = signs(shown), j = firstGap(x, y); if (j !== -1) out.push(`signs part at ${j}: wrote "${x.slice(Math.max(0, j - 12), j + 12)}", shows "${y.slice(Math.max(0, j - 12), j + 12)}"`);
    const hrefs = [...got.html.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")), full = (u) => (/^\/(?!\/)/.test(u) ? new URL(u, home).href : u.replace(/^(?:[\w./-]*\/)?([\w-]+)\.md$/, "https://corpus.333.eco/read/$1"));
    const k = firstGap(want.urls.map(full), hrefs); if (k !== -1) out.push(`links part at ${k}: wrote "${want.urls[k]}", goes to "${hrefs[k]}"`);
    if (got.lost.length) out.push(`a link to a part that isn't there: #${got.lost[0]}`);
    const odd = [...got.html.matchAll(/<\/?([a-z]\w*)((?:\s+[a-z-]+="[^"<>]*")*)>|<(?=[^<>]*)/gi)].find((m) => !m[1] || !/^(a|p|em|strong|code|pre|h[2-6]|ul|ol|li|hr|blockquote|table|thead|tbody|tr|th|td|sub|sup|div|span)$/.test(m[1]) || /\s(?!href=|id=|value=|class="(wide|mk|sm)"|tabindex="0"|role="group"|aria-label=)[a-z-]+=/.test(m[2]) || /href="(?!https?:|mailto:|#)/.test(m[2]));
    const open = []; for (const [, end, tag] of got.html.matchAll(/<(\/?)(\w+)[^>]*>/g)) { if (tag === "hr") continue; if (!end) open.push(tag); else if (open.pop() !== tag) { out.push(`tags closed out of order near </${tag}>`); break; } }
    if (open.length && !out.some((m) => m.startsWith("tags"))) out.push(`a tag left open: <${open.at(-1)}>`);
    const star = /(?:^|\n)\s*\*{1,3}[^\s*][^\n]{0,40}|[^\n]{0,40}[^\s*]\*{1,3}(?=\n|$)/.exec(wordsOf(got.html.replace(/<code>.*?<\/code>/gs, "x"))); if (star) out.push(`a star that should have been italics: "${star[0].trim()}"`);
    const tiny = [...got.html.matchAll(/<span class="sm">(.*?)<\/span>/g)].find((m) => m[1] !== "℠"); if (tiny) out.push(`words set small that aren't the service mark: "${tiny[1]}"`);
    if (odd) out.push(`a tag the renderer doesn't make: ${got.html.slice(odd.index, odd.index + 60)}`);
    return out;
}
export function selftest() {
    const doc = (text, title = "T") => ({ text, title, provenance: { canonical_url: "thonly.org/research/x" } }), broken = (f) => (t, o) => { const r = renderPaper(t, o); return { ...r, html: f(r.html) }; };
    const good = doc('# T\n\nA *b* **c** [d](/x) `e|f` <https://g.example/>.\n\n26. one\n27. two\n    - in\n\n28. three\n\n| a | b |\n|---|---|\n| `c|d` | e |\n\n```js\n<b onclick="1">\n```\n\n## 2 · Theravāda\n\n[up](#2--theravada) <img src=x onerror=1> [r](y.md)');
    const say = check(good); if (say.length) throw new Error(`reader-words refuses a good paper: ${say.join(" · ")}`);
    const bad = { "a lost word": broken((h) => h.replace("three", "")), "a lost list number": broken((h) => h.replace('value="27"', 'value="2"')), "a lost sign": broken((h) => h.replace("&lt;img src=x", "&lt;img srcx")), "two words glued": broken((h) => h.replace("A <em>", "A<em>")), "a changed address": broken((h) => h.replace("thonly.org/x", "thonly.org/y")), "tags out of order": broken((h) => h.replace("<strong>c</strong>", "<strong><em>c</strong></em>")), "a stray star": broken((h) => h.replace("<p>A ", "<p>*A ")), "small words": broken((h) => h.replace("three", '<span class="sm">three</span>')), "a live tag": broken((h) => h.replace("&lt;img src=x onerror=1&gt;", '<img src="x">')), "a script address": broken((h) => h.replace('href="https://thonly.org/x"', 'href="javascript:1"')) };
    for (const [name, draw] of Object.entries(bad)) if (!check(good, draw).length) throw new Error(`reader-words missed ${name}`);
    if (!check(doc("[x](#nowhere)")).length) throw new Error("reader-words missed a link to nowhere");
}
export const checkAll = (documents) => { selftest(); return documents.flatMap((d) => check(d).map((m) => `${d.slug}: ${m}`)); };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const f = process.argv[2] ?? join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "dist", "corpus.json"), index = JSON.parse(readFileSync(f, "utf8")), documents = [...index.documents, ...(index.held ?? [])], out = checkAll(documents);
    for (const m of out) console.error(m);
    console.log(out.length ? `reader-words: ${out.length} difference(s)` : `reader-words: all ${documents.length} papers are drawn whole: words, signs, list numbers and links`);
    process.exit(out.length ? 1 : 0);
}
