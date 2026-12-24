// The library's web pages: built files, one search, and a plain page for an address that isn't here.
//
// ⭐ THE FILES ARE BUILT, NEVER ASSEMBLED PER VISIT (scripts/build-site.mjs, run by the sync step from the same pinned index this Worker
// serves). A visit reads site.json, a small list of the files that exist, and the file itself. It never loads the corpus.
// ⛔ NOTHING HERE RECORDS ANYTHING, and nothing may: the page says so, and so does legal/privacy.md. No `record`, no `beacon`, no log
// line with a word of a search in it. Only `search` loads the corpus, and a failure there is answered, never thrown (an uncaught error
// is still logged by the platform).
import { fold, match, terms } from "../../src/search.mjs";
import { esc, lost, page, searchFailed, searchFound } from "../site/templates.mjs";
import { WORDS } from "../site/words.mjs";

const HTML_HEADERS = {
    "content-type": "text/html; charset=utf-8",
    // Everything the page uses is on this address. Style ATTRIBUTES are allowed (each book's width and height); style blocks and any
    // script that is not a file of ours are not.
    "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    vary: "Accept"
};

/** Asks for data and not for a page. A link-preview fetcher sends any type at all or nothing, and gets the page. */
export const wantsJson = (request) => {
    const a = (request.headers.get("accept") ?? "").toLowerCase();
    return (a.includes("application/json") || a.includes("text/event-stream")) && !a.includes("text/html");
};

let sitePromise = null;
const loadSite = (env) => {
    sitePromise ??= env.ASSETS.fetch(new Request("https://assets.local/site/site.json"))
        .then((r) => { if (!r.ok) throw new Error(`site.json asset returned ${r.status}`); return r.json(); })
        .catch((e) => { sitePromise = null; throw e; });
    return sitePromise;
};

const langOf = (path) => (path === "/km" || path.startsWith("/km/") ? "km" : "en");
const html = (body, status = 200, more = {}) => new Response(body, { status, headers: { ...HTML_HEADERS, "cache-control": "no-store", ...more } });

/** Only corpus.333.eco is for search engines, never a preview's address or the workers.dev one. */
const onlyHere = (url, r) => { if (url.hostname !== "corpus.333.eco") r.headers.set("x-robots-tag", "noindex"); return r; };

/** Every GET that is not the server's own JSON. */
export const sitePage = async (request, url, env) => onlyHere(url, await answer(request, url, env));
async function answer(request, url, env) {
    const site = await loadSite(env), path = url.pathname, f = Object.hasOwn(site.files, path) ? site.files[path] : null;
    if (f) {
        const ask = new Headers(), tag = request.headers.get("if-none-match");
        if (tag) ask.set("if-none-match", tag);
        const r = await env.ASSETS.fetch(new Request(`https://assets.local/${f.file}`, { headers: ask }));
        if (r.status !== 200 && r.status !== 304) throw new Error(`${f.file} asset returned ${r.status}`);
        const headers = new Headers(f.type.startsWith("text/html") ? HTML_HEADERS : { "content-type": f.type, "x-content-type-options": "nosniff" });
        headers.set("cache-control", f.cache);
        if (r.headers.get("etag")) headers.set("etag", r.headers.get("etag"));
        return new Response(r.body, { status: r.status, headers });
    }
    // One address per page: /km → /km/, and no trailing slash anywhere else.
    const other = path === "/km" ? "/km/" : path.replace(/\/+$/, "");
    if (other !== path && Object.hasOwn(site.files, other)) return new Response(null, { status: 308, headers: { location: other + url.search } });
    if (wantsJson(request)) return new Response(JSON.stringify({ error: "not found", mcp: `${url.origin}/mcp`, about: `${url.origin}/about.json` }), { status: 404, headers: { "content-type": "application/json", "access-control-allow-origin": "*", vary: "Accept" } });
    const lang = langOf(path);
    return html(page({ lang, title: WORDS[lang].lost, main: lost(lang), files: site.names }), 404);
}

/** A passage as plain words: the paper's own text without its markup, cut where the index cut it. */
const plain = (s) => s.replace(/<[^>\n]*>/g, "").replace(/!?\[([^\]\n]*)\]\([^)\s]*\)?/g, "$1").replace(/\]\([^)\s]*\)?/g, "").replace(/^\s*(?:[>#|+-]+\s*)+/gm, "").replace(/\s*\|\s*/g, " ").replace(/[*`\[\]]|\\(?=[*_|])/g, "").replace(/[-─═]{4,}/g, " ").replace(/\s+/g, " ").trim();

/** The found words, marked. Compared the way the search compares them, so `metta` marks *mettā*; cut from the original. */
const mark = (s, needles) => {
    const hay = fold(s.toLowerCase());
    if (hay.length !== s.length) return esc(s);
    const hits = [];
    for (const n of needles) for (let i = hay.indexOf(n); n && i !== -1; i = hay.indexOf(n, i + n.length)) hits.push([i, i + n.length + (/^[\p{L}\p{M}\p{N}]*/u.exec(s.slice(i + n.length))?.[0].length ?? 0)]);
    let out = "", at = 0;
    for (const [a, b] of hits.sort((x, y) => x[0] - y[0])) { if (a < at) continue; out += `${esc(s.slice(at, a))}<mark>${esc(s.slice(a, b))}</mark>`; at = b; }
    return out + esc(s.slice(at));
};

/** What a search finds: titles of every paper on the shelf, and the text of every paper the index serves. Newest first, all of them. */
export function findPapers(papers, bySlug, words) {
    const found = [];
    for (const p of papers) {
        const doc = p.h ? null : bySlug.get(p.g), m = doc ? match(doc.text, words, 260) : null;
        if (!m && !match(p.n ? `${p.t} ${p.n}` : p.t, words)) continue;
        const whole = fold(words.toLowerCase()).trim();
        found.push(m ? { ...p, x: mark(plain(m.excerpt), m.mode === "phrase" ? [whole] : terms(words)) } : p);
    }
    return found; // `papers` is newest first already, and the page refuses a list that is not
}

export const SEARCHES = new Set(["/search", "/km/search"]);
const LIMIT = 120;

/** POST /search. The words are read, used for this answer, and dropped. */
export async function siteSearch(request, url, env, loadCorpus) {
    const lang = langOf(url.pathname);
    let site, words = "";
    try {
        site = await loadSite(env);
        const body = (await request.text()).slice(0, 8 * LIMIT);
        words = (new URLSearchParams(body).get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, LIMIT);
        if (!words) return new Response(null, { status: 303, headers: { location: url.pathname } });
        const corpus = await loadCorpus(env), found = findPapers(site.papers, corpus.bySlug, words);
        return html(page({ lang, title: WORDS[lang].find, twin: "/search", main: searchFound(found, lang, words), files: site.names }));
    } catch {
        if (!site) return html(`<!doctype html><title>The Corpus</title><p>${WORDS[lang].fail}. ${WORDS[lang].failp}</p>`, 503);
        return html(page({ lang, title: WORDS[lang].find, twin: "/search", main: searchFailed(lang, words), files: site.names }), 503);
    }
}
