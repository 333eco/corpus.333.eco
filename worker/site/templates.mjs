// The library's pages: one shell and one function per page. Pure functions over the words, the drawings and a list of papers, so the
// build (scripts/build-site.mjs) writes the pages with them and the Worker (src/site.mjs) renders a search with the same ones.
// ⛔ Nothing here may promise a reader ("read it here"), give a number of papers, or say a served text equals its fingerprint.
import { WORDS } from "./words.mjs";
import { CHAT, CHECK, CRYSTAL, GAP, ICON, LOGO, MOTES, SHELF } from "./art.mjs";

export const ORIGIN = "https://corpus.333.eco";
export const SHELVES = ["research", "essays", "positions", "white-papers", "letters", "program"];
const MCP = `${ORIGIN}/mcp`;

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const at = (lang, path) => (lang === "km" ? "/km" : "") + path;
const KM = "០១២៣៤៥៦៧៨៩";
const dateOf = (iso, lang) => {
    const [y, m, d] = iso.split("-"), s = `${+d} ${WORDS[lang].mo[+m - 1]} ${y}`;
    return lang === "km" ? s.replace(/\d/g, (x) => KM[x]) : s;
};
// "aquarius℠" never breaks across a line, and the service mark is set small.
// ⛔ In text only: the same words can stand in a search box's value or a book's title attribute, where a tag would break the page.
const marks = (html) => html.replace(/>[^<]+/g, (text) => text.replace(/(Miss Aquarius)℠/g, '<span class="nb">$1<span class="sm">℠</span></span>'));
const noStop = (s) => s.replace(/[.។]$/, "");

/** The search box. A real form, so it works with no script, and POST, so the words are never in an address. */
const find = (lang, value = "") => {
    const t = WORDS[lang];
    return `<form class="find" role="search" method="post" action="${at(lang, "/search")}"><input type="search" name="q" maxlength="120" autocomplete="off" enterkeyhint="search" aria-label="${t.find}" placeholder="${t.find}" value="${esc(value)}"><button aria-label="${t.find}">${ICON.look}<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></button></form>`;
};

/** Each spine is a real paper. Its width follows the paper's length and its height its name, so it always looks the same. */
const spine = (p, t, lang, first) => {
    let k = 0;
    for (const c of p.g) k = (k * 31 + c.codePointAt(0)) % 9973;
    const label = `${p.t}. ${t.sh[p.s][0]}, ${dateOf(p.d, lang)}${p.h ? `. ${t.held}` : ""}`;
    return `<a class="b ${p.s} v${k % 3}${p.h ? " held" : ""}${first ? " out" : ""}" href="${esc(p.u)}" title="${esc(p.t)}" aria-label="${esc(label)}" data-d="${dateOf(p.d, lang)}" data-s="${t.sh[p.s][0]}" data-k="${p.s}" style="--w:${26 + Math.min(24, Math.floor(p.w / 900))}px;--h:${176 + (k % 62)}px"><span>${esc(p.t.split(/: | — /)[0])}</span></a>`;
};
const pill = (t) => `<span class="pill">${t.held}</span>`;

const shelf = (papers, lang) => {
    const t = WORDS[lang], p = papers[0];
    return `<div class="row" role="group" aria-label="${t.shelves}">${papers.map((x, i) => spine(x, t, lang, i === 0)).join("")}</div>`
        + `<div class="plank"><button type="button" class="step" aria-label="${t.newer}" data-go="-1">${ICON.left}</button>`
        + `<a class="tag" href="${esc(p.u)}"><span class="m"><i class="dot ${p.s}"></i><span class="s">${t.sh[p.s][0]}</span><time>${dateOf(p.d, lang)}</time><span class="pill"${p.h ? "" : " hidden"}>${t.held}</span></span><b lang="en">${esc(p.t)}</b><span class="go">${ICON.go}</span></a>`
        + `<button type="button" class="step" aria-label="${t.older}" data-go="1">${ICON.right}</button></div>`;
};

const hero = (papers, lang) => {
    const t = WORDS[lang];
    return `<section class="hero">${MOTES.small.replace('class="motes"', 'class="motes small"')}${MOTES.wide.replace('class="motes"', 'class="motes wide"')}${CRYSTAL}<div class="say"><p class="eb">${t.eb}</p><h1>${t.h1}</h1><p class="lede">${t.lede}</p>${find(lang)}<p class="fine">${t.findn}</p></div><div class="lean">${shelf(papers, lang)}</div></section>`;
};

const ask = (lang) => {
    const t = WORDS[lang], step = ([a, b], more = "") => `<li><div><b>${a}</b> ${b}${more}</div></li>`;
    return `<section class="ask"><div><h2>${t.ask}</h2><p class="intro">${t.askp}</p><ol class="steps">`
        + step(t.s1, `<div class="addr"><code>${MCP}</code><button type="button" class="btn" data-copy="${MCP}">${t.copy}</button></div>`)
        + step(t.s2) + step(t.s3, `<p class="try">${t.try}</p>`)
        + `</ol><p class="free">${t.free}</p></div><div class="chat">${CHAT}</div>`
        + `<div class="dev"><p><b>Claude Code:</b> <code>claude mcp add --transport http corpus ${MCP}</code></p><p><b>${t.own}</b> <code>npx @333eco/corpus</code><br>${t.own2}</p><p><a href="https://thonly.org/research/mcp">${t.tools}</a></p></div></section>`;
};

export const home = (papers, lang) => {
    const t = WORDS[lang], anyHeld = papers.some((p) => p.h);
    return hero(papers, lang)
        + `<h2>${t.shelves}</h2><div class="g g3">${SHELVES.map((s) => `<a class="c shelf" href="${at(lang, `/shelf/${s}`)}"><div class="art">${SHELF[s]}</div><div class="tx"><h3>${t.sh[s][0]}</h3><p>${t.sh[s][1]}</p></div></a>`).join("")}</div>`
        + `<p class="under">${t.under}${anyHeld ? (lang === "km" ? "" : " ") + t.underHeld : ""}</p>`
        + ask(lang)
        + `<h2>${t.check}</h2><div class="g g3 ck">${["print", "date", "copy"].map((a, i) => `<article class="c"><div class="art">${CHECK[a]}</div><div class="tx"><h3>${noStop(t.ck[i][0])}</h3><p>${t.ck[i][1]}</p></div></article>`).join("")}</div>`
        + `<div class="two"><div class="act"><a class="btn" href="https://explorer.333.eco/corpus">${t.ckb}</a><p>${t.ckn}</p></div><div class="limit"><h3>${noStop(t.lim[0])}</h3><p>${t.lim[1]}</p></div></div>`
        + `<div class="g g2 last"><section class="pr"><h2>${t.freeh}</h2><p>${t.freep}</p></section><section class="pr"><h2>${t.who}</h2><p>${t.whop}</p><p>${t.more} <a href="https://thonly.org/about">${t.whol}</a></p></section></div>`
        + `<section class="rec"><h2>${t.rec}</h2><p>${t.rec1}</p><p>${t.rec2}</p></section>`;
};

/** A list of papers, newest first and never any other order. `x` is a found passage, already escaped and marked. */
const list = (papers, lang) => {
    const t = WORDS[lang];
    if (papers.some((p, i) => i && p.d > papers[i - 1].d)) throw new Error("a list that is not newest first");
    return `<ul class="list">${papers.map((p) => `<li><a href="${esc(p.u)}"><span class="m"><i class="dot ${p.s}"></i>${t.sh[p.s][0]} · ${dateOf(p.d, lang)}${p.h ? pill(t) : ""}</span><b lang="en">${esc(p.t)}</b>${p.x ? `<p lang="en">${p.x}</p>` : ""}</a></li>`).join("")}</ul>`;
};
const top = (lang, h, p = "", box = "") => `<section class="top"><a class="back" href="${at(lang, "/")}">← ${WORDS[lang].all}</a><h1 tabindex="-1">${h}</h1>${p ? `<p>${p}</p>` : ""}${box}</section>`;
const empty = (tag, h, p, more = "") => `<div class="empty">${GAP}<${tag}>${h}</${tag}><p>${p}</p>${more}</div>`;

export const onShelf = (papers, lang, s) => top(lang, ...WORDS[lang].sh[s]) + list(papers.filter((p) => p.s === s), lang);
export const searchEmpty = (lang) => top(lang, WORDS[lang].find, "", find(lang) + `<p class="fine">${WORDS[lang].findn}</p>`);
export const searchFound = (papers, lang, q) => (papers.length
    ? top(lang, WORDS[lang].found.replace("{q}", () => esc(q)), "", find(lang, q)) + list(papers, lang)
    : top(lang, WORDS[lang].find, "", find(lang, q)) + empty("h2", WORDS[lang].none.replace("{q}", () => esc(q)), WORDS[lang].nonep));
export const searchFailed = (lang, q) => {
    const t = WORDS[lang];
    return top(lang, t.find, "", find(lang, q)) + empty("h2", t.fail, t.failp, `<form method="post" action="${at(lang, "/search")}"><input type="hidden" name="q" value="${esc(q)}"><button class="btn">${t.again}</button></form>`);
};
export const lost = (lang) => empty("h1", WORDS[lang].lost, WORDS[lang].lostp, `<a class="btn" href="${at(lang, "/")}">${WORDS[lang].home}</a>`);

/**
 * The page around `main`. `files` names the hashed style and scripts. `path` is the English path of this page; null when it has no
 * address of its own (a search's answer, a missing page), which also keeps it out of search engines.
 */
export function page({ lang, path = null, title, about = "", main, files, twin = path }) {
    const t = WORDS[lang], here = (l) => at(l, twin ?? "/"), full = title ? `${title} · The Corpus` : "The Corpus";
    const card = lang === "km" ? [t.h1, t.card] : ["The Corpus: papers you can check for yourself", t.card];
    const langs = [["en", "EN"], ["km", "ខ្មែរ"]].map(([l, n]) => `<a href="${here(l)}" lang="${l}" data-lang="${l}"${l === lang ? ' aria-current="page"' : ""}>${n}</a>`).join("");
    const meta = path === null ? '<meta name="robots" content="noindex">\n' : `<link rel="canonical" href="${ORIGIN}${at(lang, path)}">\n`
        + [["en", "en"], ["km", "km"], ["x-default", "en"]].map(([h, l]) => `<link rel="alternate" hreflang="${h}" href="${ORIGIN}${at(l, path)}">\n`).join("")
        + `<meta property="og:type" content="website">\n<meta property="og:site_name" content="The Corpus">\n<meta property="og:locale" content="${lang === "km" ? "km_KH" : "en_US"}">\n<meta property="og:url" content="${ORIGIN}${at(lang, path)}">\n`
        + `<meta property="og:title" content="${esc(title || card[0])}">\n<meta property="og:description" content="${esc(about || card[1])}">\n<meta property="og:image" content="${ORIGIN}/og-${lang}.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="${esc(card[0])}">\n<meta name="twitter:card" content="summary_large_image">\n`;
    return `<!doctype html>
<html lang="${lang}" class="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<script src="${files.head}"></script>
<title>${esc(title ? full : card[0])}</title>
${path === null ? "" : `<meta name="description" content="${esc(about || card[1])}">\n`}${meta}<meta name="theme-color" content="#fbf8ff" media="(prefers-color-scheme:light)">
<meta name="theme-color" content="#0e0820" media="(prefers-color-scheme:dark)">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="${files.css}">
<script type="module" src="${files.app}"></script>
</head>
<body>${t.band ? `<div class="band">${t.band}</div>` : ""}<div class="w">
<header><a class="nm" href="${at(lang, "/")}">${LOGO}<span>The Corpus</span></a><nav class="lg" aria-label="Language">${langs}</nav><button type="button" class="ic" id="share" aria-label="${t.share}">${ICON.share}</button></header>
<main>${marks(main)}</main>
<footer><span>${t.f1}</span><nav><a href="${at(lang, "/privacy")}">${t.fl.privacy}</a><a href="https://github.com/333eco/corpus.333.eco">${t.fl.source}</a><a href="https://thonly.org/research/mcp">${t.fl.agents}</a></nav><p class="by"><span class="nb"><a href="https://thonly.org/">Thon Ly</a> ${t.f2[0]}</span><i> · </i><span class="nb"><a href="https://missaquarius.org/">Miss Aquarius</a><span class="sm">℠</span> ${t.f2[1]}</span></p><div class="seg">${["auto", "light", "dark"].map((v, i) => `<button type="button" data-theme="${v}" aria-pressed="${v === "auto"}">${t.theme[i]}</button>`).join("")}</div></footer>
</div><div class="toast" role="status" hidden>${t.copied}</div><template id="failed">${searchFailed(lang, "")}</template></body>
</html>
`;
}
