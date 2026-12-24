// The shelf, the search box, and three buttons: share, copy, light or dark. No error report. This page sends two things, both to this
// same address: a search, when a person presses it, and one word that the page opened (at the end of this file).
const q = (s, el = document) => el.querySelector(s), all = (s, el = document) => [...el.querySelectorAll(s)];
const store = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* storage can be blocked */ } };
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

/* ---- the shelf (reader/shelf.js, joined on by the build) ---- */
if (q(".row")) wireShelf(q(".row"), q(".tag"));

/* ---- search: the words travel in the request's body and are never put in the address ---- */
let asked = 0;
const swap = (main, title) => { q("main").replaceChildren(...main.childNodes); if (title) document.title = title; scrollTo(0, 0); q("main h1")?.focus({ preventScroll: true }); };
async function search(words, action, form) {
    const mine = ++asked, button = form && q("button", form);
    if (button) { button.disabled = true; button.classList.add("busy"); }
    try {
        const r = await fetch(action, { method: "POST", body: new URLSearchParams({ q: words }) });
        if (!r.ok) throw new Error();
        const doc = new DOMParser().parseFromString(await r.text(), "text/html");
        if (mine === asked) swap(q("main", doc), doc.title);
    } catch {
        if (mine !== asked) return;
        const main = q("#failed").content.cloneNode(true);
        for (const i of all('[name="q"]', main)) i.setAttribute("value", words);
        swap(main);
    } finally { if (button) { button.disabled = false; button.classList.remove("busy"); } }
}
document.addEventListener("submit", (e) => {
    const f = e.target.closest('form[action$="/search"]'); if (!f) return;
    e.preventDefault(); const words = q('[name="q"]', f).value.trim(), action = f.getAttribute("action");
    if (!words) return q('[name="q"]', f).focus();
    if (history.state?.q !== words) history[location.pathname === action ? "replaceState" : "pushState"]({ q: words }, "", action);
    search(words, action, f);
});
addEventListener("popstate", (e) => (e.state?.q ? search(e.state.q, location.pathname) : location.reload()));
if (history.state?.q && location.pathname.endsWith("/search")) search(history.state.q, location.pathname);

/* ---- the buttons ---- */
const toast = q(".toast"); let timer;
const copy = async (s) => { try { await navigator.clipboard.writeText(s); toast.hidden = false; clearTimeout(timer); timer = setTimeout(() => { toast.hidden = true; }, 2200); } catch { /* the address is on the page to copy by hand */ } };
for (const b of all("[data-copy]")) b.addEventListener("click", () => copy(b.dataset.copy));
q("#share").addEventListener("click", async () => {
    const url = q('meta[property="og:url"]')?.content ?? location.origin + "/"; // this page's address: an open paper's canonical one is elsewhere
    if (navigator.share) { try { await navigator.share({ title: document.title, url }); return; } catch (e) { if (e?.name === "AbortError") return; } }
    copy(url);
});
for (const a of all("[data-lang]")) a.addEventListener("click", () => store("corpus-lang", a.dataset.lang));
const themes = all("[data-theme]"), press = () => { const t = read("corpus-theme") ?? "auto"; for (const b of themes) b.setAttribute("aria-pressed", b.dataset.theme === t); };
press();
for (const b of themes) b.addEventListener("click", () => {
    const t = b.dataset.theme, dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme:dark)").matches), r = document.documentElement.classList;
    store("corpus-theme", t === "auto" ? null : t); r.toggle("dark", dark); r.toggle("light", !dark);
    for (const x of themes) x.setAttribute("aria-pressed", x === b);
});

/* ---- this page opened (src/opened.mjs says what is kept) ---- */
// Once, when a person can see it. ⛔ The path alone: never what follows a ? or a #, which can hold words someone looked for. Never a search.
const tell = () => {
    if (document.visibilityState !== "visible" || document.prerendering) return;
    document.removeEventListener("visibilitychange", tell);
    let zone = ""; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* the count goes without it */ }
    fetch("/opened", { method: "POST", body: JSON.stringify({ page: location.pathname, zone }), keepalive: true }).catch(() => {});
};
if (!navigator.webdriver && !document.documentElement.dataset.leaving && /^(\/km)?\/((shelf|read)\/[^/]+)?$/.test(location.pathname)) { document.addEventListener("visibilitychange", tell); tell(); }
