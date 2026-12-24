// The shelf, the search box, and three buttons: share, copy, light or dark. No visit counter and no error report: the only thing this
// page ever sends is a search, to this same address, when a person presses it.
const q = (s, el = document) => el.querySelector(s), all = (s, el = document) => [...el.querySelectorAll(s)];
const store = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* storage can be blocked */ } };
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const still = matchMedia("(prefers-reduced-motion:reduce)");

/* ---- the shelf: one stop for the Tab key, the arrow keys move between books, touching a book leans it out ---- */
const row = q(".row"), tag = q(".tag");
if (row) {
    const books = all(".b", row);
    const lean = (b) => {
        const was = q(".b.out", row);
        if (was === b) return;
        row.parentElement.classList.remove("lean");
        was?.classList.remove("out"); if (was) was.tabIndex = -1;
        b.classList.add("out"); b.tabIndex = 0;
        tag.href = b.href; q("b", tag).textContent = b.title; q("time", tag).textContent = b.dataset.d;
        q(".s", tag).textContent = b.dataset.s; q(".dot", tag).className = `dot ${b.dataset.k}`; q(".pill", tag).hidden = !b.classList.contains("held");
    };
    const show = (b) => { const l = b.offsetLeft - 60, r = b.offsetLeft + b.offsetWidth + 60 - row.clientWidth; if (row.scrollLeft > l) row.scrollLeft = l; else if (row.scrollLeft < r) row.scrollLeft = r; };
    for (const b of books) b.tabIndex = b.classList.contains("out") ? 0 : -1;
    row.addEventListener("click", (e) => {
        const b = e.target.closest(".b");
        // The first touch leans a book out; touching it again opens it. A new-tab click opens it at once, and so does Enter (detail 0).
        if (!b || b.classList.contains("out") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.detail) return;
        e.preventDefault(); lean(b);
    });
    row.addEventListener("focusin", (e) => { const b = e.target.closest(".b"); if (b?.matches(":focus-visible")) { lean(b); show(b); } });
    row.addEventListener("keydown", (e) => {
        const i = books.indexOf(e.target.closest(".b")), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: books.length - 1 }[e.key];
        if (i < 0 || to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault(); const b = books[Math.max(0, Math.min(books.length - 1, to))]; lean(b); b.focus({ preventScroll: true }); show(b);
    });
    for (const s of all("[data-go]")) s.addEventListener("click", () => row.scrollBy({ left: s.dataset.go * row.clientWidth * .8, behavior: still.matches ? "auto" : "smooth" }));
}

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
    const url = q('link[rel="canonical"]')?.href ?? location.origin + "/";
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
