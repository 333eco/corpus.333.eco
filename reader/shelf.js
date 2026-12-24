/* ---- the shelf: one stop for the Tab key, the arrow keys move between books, touching a book leans it out ---- */
// Joined to the site's app.js and to the screen in a chat by a build.
function wireShelf(row, tag) {
    const books = [...row.querySelectorAll(".b")], still = matchMedia("(prefers-reduced-motion:reduce)"), one = (s, el) => el.querySelector(s);
    const lean = (b) => {
        const was = one(".b.out", row);
        if (was === b) return;
        row.parentElement.classList.remove("lean");
        was?.classList.remove("out"); if (was) was.tabIndex = -1;
        b.classList.add("out"); b.tabIndex = 0;
        tag.setAttribute("href", b.getAttribute("href")); one("b", tag).textContent = b.title; one("time", tag).textContent = b.dataset.d;
        one(".s", tag).textContent = b.dataset.s; one(".dot", tag).className = `dot ${b.dataset.k}`; one(".pill", tag).hidden = !b.classList.contains("held");
    };
    const show = (b) => { const l = b.offsetLeft - 60, r = b.offsetLeft + b.offsetWidth + 60 - row.clientWidth; if (row.scrollLeft > l) row.scrollLeft = l; else if (row.scrollLeft < r) row.scrollLeft = r; };
    for (const b of books) b.tabIndex = b.classList.contains("out") ? 0 : -1;
    row.addEventListener("click", (e) => {
        const b = e.target.closest(".b");
        // The first touch leans a book out; touching it again opens it. A new-tab click opens it at once, and so does Enter (detail 0).
        if (!b || b.classList.contains("out") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.detail) return;
        e.preventDefault(); e.stopPropagation(); lean(b);
    });
    row.addEventListener("focusin", (e) => { const b = e.target.closest(".b"); if (b?.matches(":focus-visible")) { lean(b); show(b); } });
    row.addEventListener("keydown", (e) => {
        const i = books.indexOf(e.target.closest(".b")), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: books.length - 1 }[e.key];
        if (i < 0 || to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault(); const b = books[Math.max(0, Math.min(books.length - 1, to))]; lean(b); b.focus({ preventScroll: true }); show(b);
    });
    for (const s of row.parentElement.querySelectorAll("[data-go]")) s.addEventListener("click", () => row.scrollBy({ left: s.dataset.go * row.clientWidth * .8, behavior: still.matches ? "auto" : "smooth" }));
}
