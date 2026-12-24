// The reader's parts, as strings: the same ones on the web page and on the screen in a chat. Pure functions over the words and a paper's facts.
// ⛔ Nothing here may give a number of papers, a reading time, a next paper to read, or say that a shown text equals its fingerprint.
import { ICON } from "./art.mjs";
import { READ, SHARED } from "./words.mjs";
import { esc, small } from "./render.mjs";

export const wordsFor = (lang) => ({ ...SHARED[lang], ...READ[lang] });
const KM = "០១២៣៤៥៦៧៨៩";
export const dateOf = (iso, lang) => {
    const [y, m, d] = iso.split("-"), s = `${+d} ${SHARED[lang].mo[+m - 1]} ${y}`;
    return lang === "km" ? s.replace(/\d/g, (x) => KM[x]) : s;
};
const who = (p, t) => small(esc(p.by.replace(/ · /g, t.and)));

/* ---- a paper ---- */
export const cover = (p, lang, back = "") => {
    const t = wordsFor(lang);
    return `<section class="cover ${p.s}${p.t.length > 60 ? " long" : ""}">${back}<h1 lang="en" tabindex="-1">${small(esc(p.t))}</h1>${p.n && p.s !== "letters" ? `<p class="sub" lang="en">${small(esc(p.n))}</p>` : ""}<p class="by1">${t.by.replace("%s", () => who(p, t))}</p><p class="m1">${t.sh[p.s][0]} · ${dateOf(p.d, lang)}<br>${t[p.st]}${p.h ? `<br>${t.held}` : ""}</p></section>`;
};
export const bar = (lang, heads) => { const t = wordsFor(lang); return `<div class="bar">${heads.length ? `<button type="button" class="btn ghost toc-btn" data-toc>${ICON.menu}${t.toc}</button>` : ""}<a class="btn ghost" href="#about-this-paper">${ICON.check}${t.check}</a></div>`; };
const toc = (heads) => `<ul class="toc" lang="en">${heads.map(([n, h, id]) => `<li class="l${Math.min(4, n)}"><a href="#${esc(id)}">${small(esc(h))}</a></li>`).join("")}</ul>`;
/** The contents beside the text on a wide screen, and in a sheet on a small one. Until the first heading is reached the button just says so. */
export const book = (p, lang, heads, inner, pill = true) => {
    const t = wordsFor(lang), some = heads.length > 0;
    return `<div class="book">${some ? `<nav class="side" aria-label="${t.toc}"><h2>${t.toc}</h2>${toc(heads)}</nav>` : "<i></i>"}<div>${note(lang)}<div id="said" role="status"></div>${inner}${some && pill ? `<button type="button" class="here" data-toc aria-label="${t.toc}">${ICON.menu}<span>${t.toc}</span></button>` : ""}</div></div>`
        + (some ? `<dialog class="sheet" aria-label="${t.toc}"><div class="hd"><h2>${t.toc}</h2><button type="button" class="ic" data-shut aria-label="${t.close}">${ICON.close}</button></div>${toc(heads)}</dialog>` : "");
};
export const note = (lang) => (READ[lang].en ? `<p class="lang">${READ[lang].en}</p>` : "");
export const article = (html) => `<article class="txt" lang="en">${html}</article>`;
export const said = (lang, yes) => { const [a, b] = READ[lang][yes ? "yes" : "no"]; return `<div class="said">${yes ? ICON.tick : ICON.what}<div><p><b>${a}</b></p><p>${b}</p></div></div>`; };
export const citation = (p) => ({ by: p.by.replace(/ · /g, READ.en.and), t: p.t, d: dateOf(p.d, "en"), u: p.cite || p.doi ? `https://doi.org/${p.cite ?? p.doi}` : p.u });
export const about = (p, lang, chat = false) => {
    const t = wordsFor(lang), bare = (u) => esc(u.replace("https://", "")), link = (u) => `<p><a href="${esc(u)}">${bare(u)}</a></p>`, c = citation(p);
    const fact = ([h, s], more = "") => `<div class="fact"><h3>${h}</h3><p>${s}</p>${more}</div>`;
    return `<section class="about" id="about-this-paper"><h2>${t.about}</h2>`
        + fact(t.fp, `<code>${esc(p.sha)}</code>${p.h ? link(p.src) : `<a class="btn" href="https://explorer.333.eco/corpus/${esc(p.g)}">${t.fpb}</a>`}`)
        + (p.day ? fact(t.day) : "") + (p.doi ? fact(t.zen, link(`https://doi.org/${p.doi}`)) : "")
        + (p.name ? fact([t.name[0], t.name[1].replace("%s", () => who(p, t))]) : fact(t.free))
        + `<div class="fact"><h3>${t.cite}</h3><p class="cite" lang="en">${esc(c.by)}. <i>${esc(c.t)}</i>. ${c.d}. ${esc(c.u)}</p><button type="button" class="btn ghost" data-copy="${esc(`${c.by}. ${c.t}. ${c.d}. ${c.u}`)}">${t.copy}</button></div>`
        + fact(t.own, link(p.u)) + `<p class="fine">${t.end} ${chat ? t.recc : t.rec}</p></section>`;
};

/* ---- papers on a shelf, and in a list ---- */
/** Where a paper opens: here, one that isn't archived yet too (founder 2026-12-24). */
export const hrefOf = (p, lang) => `${lang === "km" ? "/km" : ""}/read/${p.g}`;
export const pill = (t) => `<span class="pill">${t.held}</span>`;
/** Each spine is a real paper. Its width follows the paper's length and its height its name, so it always looks the same. */
const spine = (p, t, lang, first, href) => {
    let k = 0;
    for (const c of p.g) k = (k * 31 + c.codePointAt(0)) % 9973;
    const label = `${p.t}. ${t.sh[p.s][0]}, ${dateOf(p.d, lang)}${p.h ? `. ${t.held}` : ""}`;
    return `<a class="b ${p.s} v${k % 3}${p.h ? " held" : ""}${first ? " out" : ""}" href="${esc(href(p, lang))}" title="${esc(p.t)}" aria-label="${esc(label)}" data-d="${dateOf(p.d, lang)}" data-s="${t.sh[p.s][0]}" data-k="${p.s}" style="--w:${26 + Math.min(24, Math.floor(p.w / 900))}px;--h:${176 + (k % 62)}px"><span>${esc(p.t.split(/: | — /)[0])}</span></a>`;
};
export const shelf = (papers, lang, href = hrefOf) => {
    const t = SHARED[lang], p = papers[0];
    return `<div class="row" role="group" aria-label="${t.shelves}">${papers.map((x, i) => spine(x, t, lang, i === 0, href)).join("")}</div>`
        + `<div class="plank"><button type="button" class="step" aria-label="${t.newer}" data-go="-1">${ICON.left}</button>`
        + `<a class="tag" href="${esc(href(p, lang))}"><span class="m"><i class="dot ${p.s}"></i><span class="s">${t.sh[p.s][0]}</span><time>${dateOf(p.d, lang)}</time><span class="pill"${p.h ? "" : " hidden"}>${t.held}</span></span><b lang="en">${esc(p.t)}</b><span class="go">${ICON.go}</span></a>`
        + `<button type="button" class="step" aria-label="${t.older}" data-go="1">${ICON.right}</button></div>`;
};
/** A list of papers, newest first and never any other order. `x` is a found passage, already escaped and marked. */
export const list = (papers, lang, href = hrefOf) => {
    const t = SHARED[lang];
    if (papers.some((p, i) => i && p.d > papers[i - 1].d)) throw new Error("a list that is not newest first");
    return `<ul class="list">${papers.map((p) => `<li><a href="${esc(href(p, lang))}"><span class="m"><i class="dot ${p.s}"></i>${t.sh[p.s][0]} · ${dateOf(p.d, lang)}${p.h ? pill(t) : ""}</span><b lang="en">${esc(p.t)}</b>${p.x ? `<p lang="en">${p.x}</p>` : ""}</a></li>`).join("")}</ul>`;
};
