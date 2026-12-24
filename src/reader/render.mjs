// A paper's own words, drawn. Markdown in; HTML out, made only of the tags written in this file.
//
// ⭐ THE READER HAS ITS OWN RENDERER BECAUSE "THE PAPER'S WORDS, UNCHANGED" INCLUDES ITS NUMBERS. The shared renderer
// (scripts/md-to-html.mjs, a copy of the estate's) starts every numbered list at 1, so a list the author began at 26 would show 1,
// and it prints a link inside the paper as raw code. Here an item keeps the number that was written.
// ⛔ NOTHING FROM A PAPER RUNS. Text is escaped before a tag is added, and an address is only http, https, mailto or a place in the
// same paper. scripts/reader-words.mjs holds this file to the source: every word, sign and number, in order.
// ⚠️ Pure and import-free: the servers, the site's build and the screen in a chat all use these bytes.

/** The service mark is set small: most fonts have no ℠, and the one a phone falls back to is large. */
export const small = (html) => html.replace(/℠/g, '<span class="sm">℠</span>');
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The place a heading is linked by: "2 · The State" is #2--the-state, and ā is a, as the papers write their own links. */
export const anchor = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");

const ITEM = /^(\s*)([-*+]|\d{1,4}[.)])(\s+)(.*)$/, FENCE = /^\s*(`{3,}|~{3,})/, HEAD = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/, RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/, ROW = /^\s*\|/, SEP = /^\s*\|[\s:|-]+\|?\s*$/;
const indent = (l) => /^\s*/.exec(l)[0].length;
const plainOf = (html) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Italics and bold, by CommonMark's own rule for runs of * and _: a run opens or closes by what stands on each side of it, and each closer
 * pairs with the nearest opener. Shortcuts with patterns lose an italic word inside an italic sentence. Works on escaped text.
 */
function emphasis(s) {
    const parts = s.split(/(\*+|_+)/), runs = [], space = (c) => !c || /\s/.test(c), sign = (c) => /[^\p{L}\p{M}\p{N}\s\ue000\ue001]/u.test(c);
    for (let i = 1; i < parts.length; i += 2) {
        const a = [...(parts[i - 1] || (i > 1 ? parts[i - 2] : ""))].at(-1) ?? "", b = [...(parts[i + 1] || parts[i + 2] || "")][0] ?? "", c = parts[i][0];
        const left = !space(b) && (!sign(b) || space(a) || sign(a)), right = !space(a) && (!sign(a) || space(b) || sign(b));
        runs.push({ i, c, n: parts[i].length, all: parts[i].length, before: "", after: "", open: c === "*" ? left : left && (!right || sign(a)), close: c === "*" ? right : right && (!left || sign(b)) });
    }
    for (let k = 0; k < runs.length; k++) {
        const z = runs[k];
        while (z.close && z.n) {
            let o = k - 1; for (; o >= 0; o--) { const x = runs[o]; if (x.c === z.c && x.open && x.n && !((x.close || z.open) && (x.all + z.all) % 3 === 0 && (x.all % 3 || z.all % 3))) break; }
            // Beyond CommonMark: *with roman* words *inside*. A star before a stop, with nothing to close, starts the italics again.
            if (o < 0) { if (z.c === "*" && z.n === z.all && /^[.,;:]/.test(parts[z.i + 1])) z.open = true; break; }
            const x = runs[o], two = x.n > 1 && z.n > 1, tag = two ? "strong" : "em"; x.n -= two ? 2 : 1; z.n -= two ? 2 : 1;
            x.after = `<${tag}>${x.after}`; z.before += `</${tag}>`;
            for (let m = o + 1; m < k; m++) runs[m].open = runs[m].close = false; // what stands between a pair can't pair across it
        }
    }
    for (const r of runs) parts[r.i] = r.before + r.c.repeat(r.n) + r.after;
    return parts.join("");
}

/** `home` is the paper's own page, for an address written without a site. `wide` names, for a screen reader, a box that moves sideways. */
export function renderPaper(text, { home = "https://thonly.org/", title = "", wide = "" } = {}) {
    const heads = [], used = new Map(), hashes = [];
    const address = (to) => {
        if (/^(https?:\/\/|mailto:)/i.test(to)) return to;
        if (to.startsWith("#")) { hashes.push(to.slice(1)); return to; }
        if (/^\/(?!\/)/.test(to)) return new URL(to, home).href;
        const md = /^(?:\.{0,2}\/)*(?:[\w-]+\/)*([\w-]+)\.md$/.exec(to);
        return md ? `https://corpus.333.eco/read/${md[1]}` : null;
    };
    const inline = (src) => {
        const kept = [], hold = (html) => `\ue000${kept.push(html) - 1}\ue001`;
        let s = src.replace(/(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (_, q, c) => hold(`<code>${esc(q.length > 1 ? c.trim() : c)}</code>`))
            .replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, (_, c) => hold(esc(c)))
            .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, (_, u) => hold(`<a href="${esc(u)}">${esc(u)}</a>`))
            .replace(/<(sub|sup)>(.*?)<\/\1>/g, (_, t, c) => hold(`<${t}>`) + c + hold(`</${t}>`))
            .replace(/\[((?:[^[\]]|\[[^[\]]*\])+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g, (all, label, to) => { const u = address(to); return u === null ? all : hold(`<a href="${esc(u)}">`) + label + hold("</a>"); });
        s = small(emphasis(esc(s))); // code and addresses are held aside, so they stay as they are
        while (/\ue000\d+\ue001/.test(s)) s = s.replace(/\ue000(\d+)\ue001/g, (_, i) => kept[i]);
        return s;
    };
    const box = (html) => `<div class="wide" tabindex="0" role="group" aria-label="${esc(wide)}">${html}</div>`;
    // A | inside code, or written \|, belongs to its cell.
    const cells = (row) => row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").match(/(?:`[^`]*`|\\.|[^|])*(?:\||$)/g).slice(0, -1).map((c) => c.replace(/\|$/, "").trim().replace(/\\\|/g, "|"));
    const heading = (n, raw) => {
        const html = inline(raw), words = plainOf(html);
        if (n === 1 && !heads.length && !used.has("") && same(words, title)) { used.set("", 0); return ""; } // the title is already on the cover
        const at = anchor(words) || "part", k = used.get(at) ?? 0, id = k ? `${at}-${k}` : at;
        used.set(at, k + 1); heads.push([Math.max(2, n), words, id]);
        return `<h${Math.max(2, n)} id="${esc(id)}">${html}</h${Math.max(2, n)}>`;
    };
    const blocks = (lines, tight = false) => {
        const out = []; let i = 0, para = [];
        const flush = () => { if (para.length) { const p = inline(para.map((l) => l.trim()).join(" ")); out.push(tight ? p : `<p>${p}</p>`); para = []; } };
        while (i < lines.length) {
            const line = lines[i];
            if (!line.trim()) { flush(); i++; continue; }
            const f = FENCE.exec(line);
            if (f) {
                flush(); const by = indent(line), body = []; i++;
                while (i < lines.length && !(lines[i].trim().startsWith(f[1]) && !lines[i].trim().replaceAll(f[1][0], ""))) { const l = lines[i++]; body.push(l.slice(Math.min(by, indent(l)))); }
                i++; out.push(box(`<pre><code>${esc(body.join("\n"))}</code></pre>`)); continue;
            }
            const h = HEAD.exec(line); if (h) { flush(); out.push(heading(h[1].length, h[2])); i++; continue; }
            if (RULE.test(line)) { flush(); out.push("<hr>"); i++; continue; }
            if (ROW.test(line) && SEP.test(lines[i + 1] ?? "")) {
                flush(); const row = (l, t) => `<tr>${cells(l).map((c) => `<${t}>${inline(c)}</${t}>`).join("")}</tr>`, head = row(line, "th"); let body = ""; i += 2;
                while (i < lines.length && ROW.test(lines[i])) body += row(lines[i++], "td");
                out.push(box(`<table><thead>${head}</thead><tbody>${body}</tbody></table>`)); continue;
            }
            if (/^\s{0,3}>/.test(line)) {
                flush(); const body = [];
                while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}>\s?/, ""));
                out.push(`<blockquote>${blocks(body)}</blockquote>`); continue;
            }
            const m = ITEM.exec(line);
            if (m && (!para.length || !/\d/.test(m[2]) || parseInt(m[2], 10) === 1)) { // a sentence that wraps onto "1985. " is not a list
                flush(); const by = m[1].length, ordered = /\d/.test(m[2]), items = []; let loose = false;
                for (let x; i < lines.length && (x = ITEM.exec(lines[i])) && x[1].length < by + 2 && x[1].length >= by - 1 && /\d/.test(x[2]) === ordered && !RULE.test(lines[i]);) {
                    const inner = [x[4]], text = x[1].length + x[2].length + x[3].length; i++;
                    while (i < lines.length) {
                        const l = lines[i];
                        if (!l.trim()) { let j = i; while (j < lines.length && !lines[j].trim()) j++; if (j < lines.length && indent(lines[j]) > x[1].length + 1) { while (i < j) inner.push(lines[i++]); loose = true; continue; } break; }
                        if (indent(l) > x[1].length + 1) { inner.push(l.slice(Math.min(text, indent(l)))); i++; continue; }
                        if (ITEM.test(l) || FENCE.test(l) || HEAD.test(l) || RULE.test(l) || ROW.test(l) || /^\s{0,3}>/.test(l) || !inner.at(-1).trim()) break;
                        inner.push(l); i++; // the rest of a sentence, written at the margin
                    }
                    items.push([ordered ? parseInt(x[2], 10) : 0, inner]);
                    let j = i; while (j < lines.length && !lines[j].trim()) j++;
                    const next = ITEM.exec(lines[j] ?? ""); if (j > i && next && /\d/.test(next[2]) === ordered && Math.abs(next[1].length - by) < 2 && !RULE.test(lines[j])) { i = j; loose = true; }
                }
                const tag = ordered ? "ol" : "ul"; out.push(`<${tag}>${items.map(([n, inner]) => `<li${ordered ? ` value="${n}"` : ""}>${blocks(inner, !loose)}</li>`).join("")}</${tag}>`); continue;
            }
            para.push(line); i++;
        }
        flush();
        return out.join("\n");
    };
    // An author's bracketed note about whose words follow gets a quiet label; its words stay.
    const html = blocks(text.split("\n")).replace(/<p>\[((?:SCAFFOLD|VERBATIM)[^\]]*)\]\s*/g, '<p><span class="mk">[$1]</span> ');
    const ids = new Set(heads.map((h) => h[2]));
    return { html, heads, lost: hashes.filter((x) => !ids.has(decodeURIComponent(x))) };
}
const bare = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const same = (a, b) => !!bare(b) && bare(a) === bare(b);

/** The words of drawn HTML, a line for each block, so that a quote can be looked for in what a reader sees. */
export const wordsOf = (html) => plainOf(html.replace(/<\/?(?:p|li|h\d|t[dhr]|pre|blockquote|div|ul|ol|hr|table)\b[^>]*>/g, "\n"));
