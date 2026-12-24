/* ---- the screen in a chat (MCP Apps, 2026-01-26) ---- */
// It asks its app for everything, through the `reader` tool, and loads nothing from an address. What a person does here is written down
// nowhere by us: the Worker keeps no row for `reader`.
const root = document.documentElement, app = q("#app"), dark = matchMedia("(prefers-color-scheme:dark)"), waiting = new Map();
let ctx = {}, can = null, count = 0, lang = "en", full = false, whole = false, turn = 0, st = { view: "wait" }, listed = null;
const keep = (v) => { try { if (v === undefined) return localStorage.getItem("corpus-lang"); localStorage.setItem("corpus-lang", v); } catch { return null; } };
const post = (m) => parent.postMessage({ jsonrpc: "2.0", ...m }, "*");
// An app says what it can do. One that didn't name a thing is still asked, but not waited for long: the reader gets the paper's address instead.
const patience = (method) => (!can ? 45000 : method === "tools/call" && !can.serverTools ? 6000 : method === "ui/open-link" && !can.openLinks ? 1000 : 45000);
const request = (method, params) => { const id = ++count; post({ id, method, params }); return new Promise((ok, no) => { waiting.set(id, { ok, no }); setTimeout(() => { if (waiting.delete(id)) no(new Error("no answer")); }, patience(method)); }); };
addEventListener("message", (e) => {
    const m = e.data; if (e.source !== parent || !m || m.jsonrpc !== "2.0") return;
    if (m.id !== undefined && !m.method) { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } return; }
    if (m.method === "ui/notifications/tool-input") start(m.params?.arguments ?? {});
    else if (m.method === "ui/notifications/host-context-changed") { const was = [full, lang].join(); Object.assign(ctx, m.params ?? {}); full = ctx.displayMode === "fullscreen"; if (m.params?.locale) tongue(); look(); if (was !== [full, lang].join()) draw(); }
    else if (m.id !== undefined) post(m.method === "ping" || m.method === "ui/resource-teardown" ? { id: m.id, result: {} } : { id: m.id, error: { code: -32601, message: "not here" } });
});
async function reader(args) {
    const r = await request("tools/call", { name: "reader", arguments: args });
    if (!r || r.isError) throw Object.assign(new Error("refused"), { none: /^no document/.test(r?.content?.[0]?.text ?? "") });
    return JSON.parse(r.content[0].text);
}
async function paper(slug) {
    const first = await reader({ slug }), rest = await Promise.all(Array.from({ length: first.parts - 1 }, (_, i) => reader({ slug, part: i + 1 })));
    return { p: first.paper, ...renderPaper([first, ...rest].map((x) => x.text).join(""), { home: first.paper.u, title: first.paper.t, wide: wordsFor(lang).wide }) };
}
function start(a) { if (a.slug) open(String(a.slug), a.find ? String(a.find) : ""); else if (a.query || a.shelf) shelfOrSearch({ query: a.query, shelf: a.shelf }); }
async function load(work, slug, again) {
    const mine = ++turn, slow = setTimeout(() => { if (mine === turn) { st = { view: "wait" }; draw(); } }, 250);
    try { const next = await work(); if (mine !== turn) return; st = next; }
    catch (e) { if (mine !== turn) return; st = e.none ? { view: "none" } : { view: "failed", again, slug }; }
    clearTimeout(slow); draw(); if (full) scrollTo(0, 0); if (full && st.words) q("#found")?.scrollIntoView({ block: "center" });
}
const open = (slug, words, from) => load(async () => ({ view: "paper", words, from, ...(await paper(slug)) }), slug, () => open(slug, words, from));
const shelfOrSearch = (a) => load(async () => { listed = { view: a.shelf ? "shelf" : "list", ...(await reader(a)) }; return listed; }, null, () => shelfOrSearch(a));

/* ---- the parts ---- */
const button = (what, kids, cls = "") => `<button type="button" class="btn ${cls}" data-do="${what}">${kids}</button>`;
const canGrow = () => (ctx.availableDisplayModes ?? []).includes("fullscreen"), scrolls = () => full || !!(ctx.containerDimensions?.height || ctx.containerDimensions?.maxHeight);
const growing = (t, words) => button("grow", canGrow() ? ICON.wide + words : words === t.whole ? t.grow : words);
const strip = (t, menu) => `<div class="strip"><b>${LOGO} The Corpus</b>${menu ? `<button type="button" class="ic" aria-label="${t.toc}" data-toc>${ICON.menu}</button>` : ""}<div class="lg" role="group" aria-label="Language">${[["en", "EN"], ["km", "ខ្មែរ"]].map(([l, n]) => `<button type="button" lang="${l}" data-lang="${l}" aria-pressed="${l === lang}">${n}</button>`).join("")}</div></div>`;
const inChat = (p) => `https://corpus.333.eco${hrefOf(p, lang)}`;
/** A list's papers open here, by the slug in their address. */
const here = (p) => `#read:${p.g}`;
const VIEW = {
    wait: (t) => `<div class="wait" role="status"><div class="dots"><i></i><i></i><i></i></div><p>${t.wait}</p></div>`,
    none: (t) => `<div class="empty">${GAP}<h1>${t.lost}</h1><p>${t.lostp}</p><a class="btn" href="https://corpus.333.eco${lang === "km" ? "/km/" : "/"}">${t.home}</a></div>`,
    failed: (t) => `<div class="empty">${GAP}<h1>${t.fail}</h1><p>${t.failp}</p><div class="row2">${button("again", t.again)}${st.slug ? `<a class="btn ghost" href="${esc(inChat({ g: st.slug }))}">${t.web}</a>` : ""}</div></div>`,
    list: (t) => { const big = full || whole, some = st.papers.length; return `<h1 class="q" tabindex="-1">${(some ? t.found : t.none).replace("{q}", () => esc(st.query))}</h1>${some ? list(big ? st.papers : st.papers.slice(0, 3), lang, here) : `<p class="soft">${t.nonep}</p>`}${!big && some > 3 ? `<div class="bar">${growing(t, t.more)}</div>` : ""}`; },
    shelf: (t) => `<div class="scene"><h2>${t.sh[st.shelf][0]}</h2><div class="lean">${shelf(st.papers, lang, here)}</div></div>${full || whole ? list(st.papers, lang, here) : st.papers.length > 1 ? `<div class="bar">${growing(t, t.more)}</div>` : ""}`,
    paper: (t) => {
        const back = st.from ? `<button type="button" class="back" data-do="back">← ${st.from.shelf ? t.sh[st.from.shelf][0] : t.found.replace("{q}", () => esc(st.from.query))}</button>` : "";
        if (full || whole) return cover(st.p, lang, back) + book(st.p, lang, st.heads, article(st.html) + about(st.p, lang, true), scrolls());
        return `${cover(st.p, lang, back)}${note(lang)}<div id="said" role="status"></div><div class="cut">${article("")}</div><div class="bar">${growing(t, t.whole)}<a class="btn ghost" href="${esc(inChat(st.p))}">${t.web}</a></div>`;
    }
};
/** The card shows the paper's first lines, or the lines around the words that were asked for. */
function fill() {
    const box = document.createElement("div"); box.innerHTML = st.html; const yes = st.words ? markWords(box, st.words) : false, big = full || whole, art = q(".txt");
    if (st.words) q("#said").innerHTML = said(lang, yes);
    if (big) { if (yes) art.replaceChildren(...box.childNodes); return; }
    const kids = [...box.children], from = yes ? kids.findIndex((k) => k.querySelector("mark")) : 0; let n = 0;
    for (const k of kids.slice(from)) { art.append(k); n += k.textContent.length; if (n > 700) break; }
    for (const x of all("[id]", art)) if (x.id !== "found") x.removeAttribute("id");
}
function draw() {
    const t = wordsFor(lang), menu = st.view === "paper" && st.heads.length && (full || whole) && scrolls();
    app.className = `app${full ? " fullv" : ""}`; app.innerHTML = `${strip(t, menu)}${t.band ? `<div class="band">${t.band}</div>` : ""}<main class="in">${VIEW[st.view](t)}</main>`;
    if (st.view === "paper") { fill(); if (full || whole) whereYouAre(); }
    if (st.view === "shelf") wireShelf(q(".row"), q(".tag"));
}
async function grow() {
    if (canGrow()) try { const r = await request("ui/request-display-mode", { mode: "fullscreen" }); ctx.displayMode = r.mode; full = r.mode === "fullscreen"; } catch { /* it stays where it is, and opens there */ }
    if (!full) whole = true;
    look(); draw(); if (full) scrollTo(0, 0); if (st.view === "paper" && st.words) q("#found")?.scrollIntoView({ block: "center" });
}
const toast = q(".toast"); let timer;
async function copy(s) {
    let done = false; try { await navigator.clipboard.writeText(s); done = true; } catch { const a = document.createElement("textarea"); a.value = s; a.readOnly = true; a.className = "off"; document.body.append(a); a.select(); try { done = document.execCommand("copy"); } catch { /* the words are on the screen to copy by hand */ } a.remove(); }
    if (done) { toast.textContent = wordsFor(lang).copied; toast.hidden = false; clearTimeout(timer); timer = setTimeout(() => { toast.hidden = true; }, 2200); }
}
document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button"), a = e.target.closest?.("a");
    if (b?.dataset.lang) { lang = b.dataset.lang; keep(lang); look(); return draw(); }
    if (b?.dataset.copy) return copy(b.dataset.copy);
    if (b?.dataset.do) return { grow, again: () => st.again(), back: () => { turn++; st = st.from; draw(); } }[b.dataset.do]();
    if (a?.getAttribute("href").startsWith("#read:")) { e.preventDefault(); return open(a.getAttribute("href").slice(6), st.view === "list" ? st.query : "", listed); }
    if (readerClick(e) || !a) return;
    e.preventDefault(); if (/^(https?:|mailto:)/.test(a.href)) request("ui/open-link", { url: a.href }).catch(() => copy(a.href));
});
function look() {
    const on = ctx.theme ? ctx.theme === "dark" : dark.matches, i = ctx.safeAreaInsets;
    root.className = `js ${lang}${on ? " dark" : " light"}`; root.lang = lang; if (i) document.body.style.padding = [i.top, i.right, i.bottom, i.left].map((x) => `${x || 0}px`).join(" ");
}
/** A stored choice, then the app's language, then the browser's, and the time zone only when neither says. */
function tongue() { const s = keep(), l = ctx.locale || navigator.language || ""; let z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no time zone */ } lang = s ? (s === "km" ? "km" : "en") : /^km/i.test(l) || (!l && z === "Asia/Phnom_Penh") ? "km" : "en"; }
dark.addEventListener("change", look);
// ⭐ The fonts are in the page and handed to the browser as bytes. An app that follows the standard's own policy refuses a font written as
// a data: address in a stylesheet (font-src has no data:), and refuses it without a word.
for (const [family, more, b64] of FONTS) try { document.fonts.add(new FontFace(family, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, more)); } catch { /* the next font in the list */ }
(async () => {
    tongue(); look(); draw();
    try {
        const r = await request("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "corpus.333.eco", version: "1" }, appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] } });
        can = r.hostCapabilities ?? null; Object.assign(ctx, r.hostContext ?? {}); full = ctx.displayMode === "fullscreen"; tongue(); look(); draw(); post({ method: "ui/notifications/initialized", params: {} });
        const size = () => { if (!full) post({ method: "ui/notifications/size-changed", params: { width: root.scrollWidth, height: Math.ceil(app.getBoundingClientRect().height) } }); }; new ResizeObserver(size).observe(app); size();
    } catch { st = { view: "failed", again: () => location.reload() }; draw(); }
})();
