// Runs before the page is drawn: the light or dark choice, and the language, on "/" only. Order: a stored choice, the browser's
// language, then the timezone as a last tiebreak. Nothing is sent anywhere.
(function () {
    var r = document.documentElement, m = matchMedia("(prefers-color-scheme:dark)"), get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
    var paint = function () { var t = get("corpus-theme"); r.classList.toggle("dark", t === "dark" || (t !== "light" && m.matches)); r.classList.toggle("light", t === "light" || (t !== "dark" && !m.matches)); };
    r.classList.add("js"); paint(); m.addEventListener("change", paint);
    if (location.pathname !== "/") return;
    var s = get("corpus-lang"), l = (navigator.language || "").toLowerCase(), z = "";
    try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    if (s === "km" || (!s && (l.indexOf("km") === 0 || ((!l || l.indexOf("en") === 0) && z === "Asia/Phnom_Penh")))) (document.documentElement.dataset.leaving = "1", location.replace("/km/" + location.search + location.hash));
})();
