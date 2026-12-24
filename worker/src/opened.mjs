// POST /opened: a page of the library was opened (founder 2026-12-24). It is counted, and nobody is.
//
// ⭐ WHAT LEAVES HERE IS THE PAGE, ITS LANGUAGE AND THE BROWSER'S TIME ZONE, and one mark when it is an administrator's own visit.
// legal/privacy.md says exactly this. The page reports to this address and not to the counter, so that the counter never sees the
// reader's address or their browser's name: thonly.org stores the name of whatever calls it, and what calls it is this Worker.
// ⛔ No id, no country, no address, no browser name, no page they came from, nothing after a # (a quote someone searched for).
// ⛔ Never a search, a page that isn't here, or anything done on the screen in a chat. A new field here changes the policy FIRST.
import { isLibraryPage } from "./site.mjs";
import { count } from "./telemetry.mjs";

// ⚠️ A COPY of thonly.org functions/src/track.ts (NON_HUMAN and its outdated-browser rule). It is judged here because the browser's name
// goes no further. test/opened.test.mjs compares the two wherever both repos are checked out.
export const NON_HUMAN =
    /HeadlessChrome|Headless|PhantomJS|Puppeteer|Playwright|ia_archiver|archive\.org|Wayback|Googlebot|Google-[A-Za-z]|GoogleOther|-Google\b|Lightpanda|meta-external|compatible;|bingbot|Baiduspider|YandexBot|DuckDuckBot|Applebot|AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|Bytespider|GPTBot|ClaudeBot|CCBot|Sogou|Slurp|spider|crawler|bot\/|bot;|bot\)/i;
export const outdatedBrowser = (ua, at) => {
    if (/Android|Mobile|iPhone|iPad|CrOS|Electron|TV|Tizen|Web0S/i.test(ua)) return false;
    const m = /Chrome\/(\d+)\./.exec(ua);
    return !!m && Number(m[1]) < 157 + Math.floor((at - Date.UTC(2026, 10, 21)) / (30 * 86400000)) - 4;
};

const done = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

/** Always the same answer, counted or not. */
export async function opened(request, url, env, ctx) {
    const h = request.headers, ua = h.get("user-agent") ?? "", from = h.get("origin");
    if (url.hostname !== "corpus.333.eco" || (from && from !== url.origin) || (h.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return done();
    if (!ua || NON_HUMAN.test(ua) || outdatedBrowser(ua, Date.now())) return done();
    try {
        const { page, zone } = JSON.parse((await request.text()).slice(0, 500));
        if (!(await isLibraryPage(env, page))) return done();
        const admin = /(?:^|;\s*)ma-admin=1\s*(?:;|$)/.test(h.get("cookie") ?? "");
        count(env, ctx, { page, lang: page.startsWith("/km/") ? "km" : "en", zone: /^[A-Za-z0-9_+/-]{1,64}$/.test(zone ?? "") ? zone : "", admin });
    } catch { /* nothing to count */ }
    return done();
}
