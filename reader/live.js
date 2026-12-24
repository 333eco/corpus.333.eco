// What a reader can do with an open paper, on the web page and on the screen in a chat: the contents, where you are, and found words.
// Joined to web.js or chat.js by a build, so it has no imports; `locate` comes from src/reader/find.mjs.
const q = (s, el = document) => el.querySelector(s), all = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion:reduce)");

/** Marks every place the words stand, and says whether there was one. Words can run across italics, links and paragraphs. */
function markWords(art, words) {
    for (const m of all("mark", art)) { const up = m.parentNode; m.replaceWith(...m.childNodes); up.normalize(); }
    const walk = document.createTreeWalker(art, NodeFilter.SHOW_TEXT), nodes = []; let text = "", was = null;
    for (let n; (n = walk.nextNode());) { const block = n.parentElement.closest("p,li,h2,h3,h4,h5,h6,td,th,pre,blockquote,div,article"); if (was && block !== was) text += "\n"; was = block; nodes.push([n, text.length]); text += n.data; }
    const places = locate(text, words);
    for (const [n, start] of nodes.reverse()) for (const [a, b] of places.filter(([a, b]) => a < start + n.data.length && b > start).reverse()) {
        const from = Math.max(0, a - start), part = from ? n.splitText(from) : n; if (b - start < from + part.data.length) part.splitText(b - start - from);
        if (part.data.trim()) { const m = document.createElement("mark"); part.replaceWith(m); m.append(part); }
    }
    q("mark", art)?.setAttribute("id", "found");
    return places.length > 0;
}

/** Names the part being read, once a heading has been reached. Until then the button only says what it opens. */
let watching = null;
function whereYouAre(top = 120) {
    removeEventListener("scroll", watching); const heads = all(".txt :is(h2,h3,h4,h5,h6)[id]"), label = q(".here span"), first = label?.textContent; let at, due = false;
    const look = () => {
        due = false; let now = null; for (const h of heads) { if (h.getBoundingClientRect().top > top) break; now = h; }
        if (label) label.parentElement.classList.toggle("rest", (q(".about")?.getBoundingClientRect().top ?? Infinity) < innerHeight * .7); // the text has ended
        if (now === at) return; at = now;
        if (label) { label.textContent = now ? now.textContent : first; label.lang = now ? "en" : ""; }
        for (const a of all(".toc a")) { const on = now && a.getAttribute("href") === `#${now.id}`; on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"); if (on) keepInView(a, a.closest(".side")); }
    };
    watching = () => { if (!due) { due = true; requestAnimationFrame(look); } }; addEventListener("scroll", watching, { passive: true }); look();
}
const keepInView = (a, box) => { if (!box) return; const r = a.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.top < b.top + 40 || r.bottom > b.bottom - 40) box.scrollTop += r.top - b.top - b.height / 3; };
const goTo = (id) => { const el = document.getElementById(id); if (!el) return false; el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" }); if (!el.hasAttribute("tabindex")) el.tabIndex = -1; el.focus({ preventScroll: true }); return true; };

/** Clicks inside a paper. Returns true when it was one of these. */
function readerClick(e) {
    const sheet = q("dialog.sheet"), a = e.target.closest?.('a[href^="#"]');
    if (e.target.closest?.("[data-toc]")) { sheet.showModal(); const now = q('[aria-current="true"]', sheet); sheet.querySelector(".toc").scrollTop = now ? now.offsetTop - 120 : 0; return true; }
    if (e.target === sheet || e.target.closest?.("[data-shut]")) { sheet.close(); return true; }
    if (!a) return false;
    let id; try { id = decodeURIComponent(a.getAttribute("href").slice(1)); } catch { return false; }
    if (sheet?.open) sheet.close();
    if (!goTo(id)) return false;
    e.preventDefault(); return true;
}
