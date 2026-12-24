// Showing a paper to the PERSON: a screen inside the chat where the app can draw one (MCP Apps, 2026-01-26), a link everywhere else.
//
// ⭐ TWO TOOLS ARE ASKED FOR BY NAME, AND ONE FEEDS THEM. get_document, read_documents and search_corpus gain no screen: an assistant
// opens ten papers before it answers, and ten screens would bury the chat.
// ⛔ TEXT ONLY, NO structuredContent, as every document tool (results.mjs says why). show_paper answers with a paper's facts and the
// reader's link, never its words, and says which tool gives them.
// ⭐ A PAPER THAT ISN'T ARCHIVED YET IS SHOWN, NEVER HANDED OVER (founder 2026-12-24). The index carries it as `held`, apart from the
// documents: these tools put it before a person, marked, and every other tool answers as if it weren't there, because it has no archive
// copy to cite yet. A list finds one by its name alone, as the site's own search does.
// ⛔ `reader` IS THE SCREEN'S OWN, AND A CALL TO IT IS WRITTEN DOWN NOWHERE (founder 2026-12-24): what a person taps, opens or searches on
// the screen isn't counted. The Worker holds that before the corpus is even loaded; legal/privacy.md says it in public.
import { READ_ONLY } from "../base-tools.mjs";
import { READER_HTML, READER_URI } from "./page.mjs";
import { SHELVES, cardOf, factsOf, findPapers, heldCard, heldFacts, newestFirst } from "./papers.mjs";
import { locate } from "./find.mjs";
import { renderPaper, wordsOf } from "./render.mjs";
import { citation, dateOf, wordsFor } from "./view.mjs";

const MIME = "text/html;profile=mcp-app", SITE = "https://corpus.333.eco";
const screen = { ui: { resourceUri: READER_URI }, "ui/resourceUri": READER_URI };
const tool = (name, title, description, properties, required, _meta) => ({ name, title, annotations: { ...READ_ONLY, title }, description, inputSchema: { type: "object", properties, ...(required ? { required } : {}) }, _meta });
const SHELF = { type: "string", enum: SHELVES };

export const READER_TOOLS = [
    tool("show_paper", "Show a paper", "Show one paper to the person: on a screen in the chat where the app has one, and as a link that opens it in a browser. Call it when they ask to see, open or read a paper themselves. It does not give you the text; get_document does. A paper marked \"Not yet archived\" can be shown to the person here, but not searched, read or quoted with the other tools.",
        { slug: { type: "string", description: "Document slug, as returned by search_corpus or list_documents." }, find: { type: "string", description: "Optional: exact words from the paper, to mark where they stand." } }, ["slug"], screen),
    tool("show_papers", "Show a shelf, or the papers that mention something", "Show the person the papers that mention something, or one shelf: on a screen in the chat where the app has one, and as links. Give `query` or `shelf`, not both. Call it once, when they ask to see the papers; use search_corpus for your own looking.",
        { query: { type: "string", description: "One or a few words that the papers contain." }, shelf: SHELF }, null, screen),
    tool("reader", "The screen's own reader", "For the screen itself: a paper's text in parts, or a list of papers. Not an answer for a person, and not for you to call.",
        { slug: { type: "string" }, part: { type: "number" }, query: { type: "string" }, shelf: SHELF }, null, { ui: { resourceUri: READER_URI, visibility: ["app"] }, "ui/resourceUri": READER_URI, "openai/widgetAccessible": true, "openai/visibility": "private" })
];
export const READER_TOOL_NAMES = READER_TOOLS.map((t) => t.name);
/** Declared at the handshake, so an app knows there is a screen. */
export const READER_CAPABILITY = { "io.modelcontextprotocol/ui": { mimeTypes: [MIME] } };

/** The page itself. An app may hold an older address: it gets today's page. Not in resources/list, which lists papers. */
export const readerPage = (uri) => (/^ui:\/\/corpus\/reader-[0-9a-f]+\.html$/.test(String(uri))
    ? { contents: [{ uri, mimeType: MIME, text: READER_HTML, _meta: { ui: { prefersBorder: true, permissions: { clipboardWrite: {} }, csp: { connectDomains: [], resourceDomains: [] } }, "openai/widgetDomain": SITE } }] }
    : null);

// Apps cut or refuse a long tool result, each at its own size; the longest paper is 178 KB. A part ends between two characters, never inside one.
export const PART = 60_000;
const parts = (text) => { const out = []; for (let a = 0; a < text.length;) { let b = Math.min(text.length, a + PART); if (b < text.length && /[\ud800-\udbff]/.test(text[b - 1])) b--; out.push(text.slice(a, b)); a = b; } return out.length ? out : [""]; };
const say = (text) => ({ content: [{ type: "text", text }] });
const paperOf = ({ bySlug, held = [] }, slug) => { const d = bySlug.get(String(slug ?? "")) ?? held.find((x) => x.slug === slug); if (!d) throw new Error(`no document with slug "${slug}". Call list_documents to see what is available.`); return d; };
const facts = (held = [], d) => (held.includes(d) ? heldFacts(d) : factsOf(d));
const UNARCHIVED = "It is not archived yet, so there is no copy to cite: don't quote it, or answer from it.";
const LINES = 25;

/** Words on the Web go after the #, which a browser never sends. */
const readLink = (slug, find) => `${SITE}/read/${slug}${find ? `#find=${encodeURIComponent(find)}` : ""}`;

function listed({ documents, bySlug, held = [] }, args) {
    const query = String(args?.query ?? "").replace(/\s+/g, " ").trim().slice(0, 120), shelf = args?.shelf;
    if (!query === !shelf) throw new Error("give query or shelf, one of the two.");
    if (shelf && !SHELVES.includes(shelf)) throw new Error(`no shelf "${shelf}". The shelves: ${SHELVES.join(", ")}.`);
    const all = newestFirst([...documents.map(cardOf), ...held.map(heldCard)]);
    return { query, shelf, papers: shelf ? all.filter((p) => p.s === shelf) : findPapers(all, bySlug, query) };
}

export function callReaderTool(corpus, name, args) {
    const t = wordsFor("en");
    if (name === "show_paper") {
        const d = paperOf(corpus, args?.slug), p = facts(corpus.held, d), find = String(args?.find ?? "").trim(), c = citation(p);
        const there = find && locate(wordsOf(renderPaper(d.text, { home: p.u, title: p.t }).html), find).length;
        return say([`${p.t}${p.n ? `\n${p.n}` : ""}`, `${c.by} · ${c.d} · ${t.sh[p.s][0]}\n${t[p.st]}${p.h ? `\n${t.held}.` : ""}`, ...(find ? [there ? `${t.yes[0]} The link marks them.` : t.no.join(" ")] : []),
            `Read it in your browser:\n${readLink(p.g, find)}`,
            [`${p.name ? `Free to use, as long as you name the author, ${c.by}` : "Free to use, without asking"} (${p.lic === "CC0-1.0" ? "CC0 1.0" : p.lic === "CC-BY-4.0" ? "CC BY 4.0" : p.lic}).`, `Fingerprint of the file (SHA-256):\n${p.sha}`, ...(p.doi ? [`Archive copy: https://doi.org/${p.doi}`] : []), p.h ? `The file: ${p.src}` : `Check the file: https://explorer.333.eco/corpus/${p.g}`].join("\n"),
            `[The person may now have the paper on a screen, or can open the link. ${p.h ? UNARCHIVED : `For its text, call get_document with slug "${p.g}".`}]`].join("\n\n"));
    }
    if (name === "reader" && args?.slug !== undefined) {
        const d = paperOf(corpus, args.slug), all = parts(d.text), n = Number(args.part ?? 0);
        if (!(n in all)) throw new Error("no such part");
        return say(JSON.stringify({ ...(n ? {} : { paper: facts(corpus.held, d), parts: all.length }), ...(corpus.held?.includes(d) ? { note: `For the person's screen only. ${UNARCHIVED}` } : {}), text: all[n] }));
    }
    const { query, shelf, papers } = listed(corpus, args);
    if (name === "show_papers") {
        if (!papers.length) return say(`Nothing found for “${query}”. Try one word, or a simpler one.`);
        const more = papers.length - LINES;
        return say(`${shelf ? `${t.sh[shelf][0]}, newest first:\n${SITE}/shelf/${shelf}` : `Papers that mention “${query}”, newest first:`}\n\n${papers.slice(0, LINES).map((p) => `${p.t}\n${t.sh[p.s][0]} · ${dateOf(p.d, "en")}${p.h ? ` · ${t.held}` : ""}\n${readLink(p.g, "")}`).join("\n\n")}${more > 0 ? `\n\n[${more} more. ${shelf ? "The shelf's own page lists them all." : "A narrower query lists fewer."}]` : ""}\n\n[The person may now have these on a screen. For a paper's text, call get_document with its slug.${papers.slice(0, LINES).some((p) => p.h) ? ` One marked "${t.held}" can only be shown: there is no copy to cite yet, so don't quote it, or answer from it.` : ""}]`);
    }
    return say(JSON.stringify({ query: query || undefined, shelf, papers }));
}

/** For the counter: how many papers a show tool gave. Read from the answer, so it can't disagree with it. */
export const shownIn = (result) => (result?.content?.[0]?.text?.match(/^https:\/\/corpus\.333\.eco\/read\//gm) ?? []).length;
