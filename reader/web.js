/* ---- the web page ---- */
// ⭐ Quoted words arrive after the # ("/read/<slug>#find=…"), the one part of an address a browser never sends. Nothing here asks for anything.
function find() {
    let words = ""; try { words = decodeURIComponent(/^#find=(.*)$/s.exec(location.hash)?.[1] ?? ""); } catch { /* an address cut in the middle of a letter */ }
    const box = q("#said"); box.replaceChildren(); const yes = markWords(q(".txt"), words);
    if (!words.trim()) return;
    box.append(q(yes ? "#said-yes" : "#said-no").content.cloneNode(true));
    if (yes) { const m = q("#found"), wide = m.closest(".wide"); m.scrollIntoView({ block: "center" }); if (wide) wide.scrollLeft = Math.max(0, m.offsetLeft - 60); }
    else scrollTo(0, 0);
}
document.addEventListener("click", readerClick);
addEventListener("hashchange", find);
document.fonts.ready.then(() => { whereYouAre(); if (location.hash.startsWith("#find=")) find(); });
