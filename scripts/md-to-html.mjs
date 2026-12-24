// Minimal Markdown -> HTML. ONE renderer, TWO consumers.
//
// ⭐ IT LIVES IN src/ ON PURPOSE. It is imported by the build scripts (node) AND
// bundled into the browser (Lit pages that render src/content/*.md via ?raw), so
// one markdown file is the single source for both the crawler payload and the
// page a human reads. vite's root is "src" and tsconfig's rootDir is "./src", so
// a component cannot import from scripts/ — hence the move here in 2026-09.
// Types are declared in the sibling md-to-html.d.mts.
//
// Deliberately not a full CommonMark implementation. It began as crawler-only
// output for papers, where the note was that it "need not be pretty". ⚠️ THAT IS
// NO LONGER TRUE: this output is now styled and shown to people (see
// src/markdown-page.ts), so a rendering bug is visible rather than buried. Text
// must still be CORRECT and COMPLETE above all.
//
// Covers the block grammar this corpus actually uses: frontmatter, fenced code,
// ATX headings, blockquotes, tables, ordered/unordered lists, horizontal rules,
// paragraphs, and inline emphasis / code / links.

const esc = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Underscore emphasis (_x_ / __x__ / ___x___). The corpus uses it as freely as
// asterisks, and without it every underscore printed literally. CommonMark's
// intraword rule: the opener must not follow a word character, the closer must
// not precede one, so snake_case and URLs like /a_b_c are left alone. "/" is
// also refused before an opener so a path segment is never read as emphasis.
// Applied only OUTSIDE code spans (see inline()).
function underscores(s) {
    return s
        .replace(/(?<![\w/_])___(?=\S)(.+?)(?<=\S)___(?!\w)/g, "<strong><em>$1</em></strong>")
        .replace(/(?<![\w/_])__(?=\S)(.+?)(?<=\S)__(?!\w)/g, "<strong>$1</strong>")
        .replace(/(?<![\w/_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, "<em>$1</em>");
}

function inline(s) {
    const withCode = esc(s)
        .replace(/`([^`]+?)`/g, "<code>$1</code>")
        .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/(?<!\*)\*([^*]+?)\*(?!\*)/g, "<em>$1</em>");
    // split on code spans so underscores inside them stay literal
    return withCode
        .split(/(<code>[\s\S]*?<\/code>)/)
        .map((part, i) => (i % 2 ? part : underscores(part)))
        .join("")
        .replace(
            // Absolute URLs, or ROOT-RELATIVE ones (/research/mcp). The relative
            // half was added when pages began rendering from these files: an
            // internal link written as literal text is invisible to a reader and
            // to a crawler alike. Additive — it only matches what was previously
            // left alone.
            /\[(.+?)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,
            '<a href="$2">$1</a>'
        );
}

export function stripFrontmatter(md) {
    return md.replace(/^---\n[\s\S]*?\n---\n/, "");
}

// A quoted value is read with its escapes: `"…\\"aura\\"…"` is `…"aura"…`. Stripping only the outer quotes left a literal
// backslash in two subtitles, which every consumer then printed (a page, llms.txt). v1.11.0.
const unquote = (v) => {
    const dq = /^"(.*)"$/.exec(v);
    if (dq) return dq[1].replace(/\\(["\\])/g, "$1");
    const sq = /^'(.*)'$/.exec(v);
    return sq ? sq[1].replace(/''/g, "'") : v;
};

export function frontmatter(md) {
    const m = md.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) return {};
    const out = {};
    for (const line of m[1].split("\n")) {
        const i = line.indexOf(":");
        if (i === -1) continue;
        out[line.slice(0, i).trim()] = unquote(line.slice(i + 1).trim());
    }
    return out;
}

export function mdToHtml(md) {
    const lines = stripFrontmatter(md).split("\n");
    const out = [];
    let i = 0;
    let para = [];

    const flushPara = () => {
        if (para.length) {
            out.push(`<p>${inline(para.join(" ").trim())}</p>`);
            para = [];
        }
    };

    while (i < lines.length) {
        const line = lines[i];

        // fenced code
        if (/^\s*```/.test(line)) {
            flushPara();
            const buf = [];
            i++;
            while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
            i++;
            out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
            continue;
        }

        // horizontal rule
        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
            flushPara();
            out.push("<hr>");
            i++;
            continue;
        }

        // ATX heading
        const h = line.match(/^(#{1,6})\s+(.*)$/);
        if (h) {
            flushPara();
            const n = h[1].length;
            out.push(`<h${n}>${inline(h[2].trim())}</h${n}>`);
            i++;
            continue;
        }

        // table: a header row followed by a separator row
        if (/^\s*\|/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
            flushPara();
            const cells = (r) =>
                r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
            const head = cells(line);
            i += 2;
            const body = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) body.push(cells(lines[i++]));
            out.push(
                "<table><thead><tr>" +
                    head.map((c) => `<th>${inline(c)}</th>`).join("") +
                    "</tr></thead><tbody>" +
                    body
                        .map(
                            (r) =>
                                "<tr>" +
                                r.map((c) => `<td>${inline(c)}</td>`).join("") +
                                "</tr>"
                        )
                        .join("") +
                    "</tbody></table>"
            );
            continue;
        }

        // blockquote
        if (/^\s*>/.test(line)) {
            flushPara();
            const buf = [];
            while (i < lines.length && /^\s*>/.test(lines[i]))
                buf.push(lines[i++].replace(/^\s*>\s?/, ""));
            out.push(`<blockquote>${mdToHtml(buf.join("\n"))}</blockquote>`);
            continue;
        }

        // lists
        if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
            flushPara();
            const ordered = /^\s*\d+\./.test(line);
            const items = [];
            while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
                let item = lines[i++].replace(/^\s*([-*+]|\d+\.)\s+/, "");
                // continuation lines belonging to this item
                while (i < lines.length && /^\s{2,}\S/.test(lines[i]) &&
                       !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
                    item += " " + lines[i++].trim();
                }
                items.push(`<li>${inline(item)}</li>`);
            }
            out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
            continue;
        }

        if (!line.trim()) {
            flushPara();
            i++;
            continue;
        }

        para.push(line);
        i++;
    }
    flushPara();
    return out.join("\n");
}

// Plain text, for length checks and for llms.txt summaries.
export function mdToText(md) {
    return stripFrontmatter(md)
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/[#>*`_|]/g, " ")
        .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}
