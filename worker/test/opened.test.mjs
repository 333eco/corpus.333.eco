// A page opened in a browser: exactly what is passed on, and everything that must pass on nothing. Run after `npm run sync`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { NON_HUMAN, outdatedBrowser } from "../src/opened.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), PUBLIC = join(HERE, "..", "public"), O = "https://corpus.333.eco";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1";
let n = 0;
async function world({ answer = 204, bound = true } = {}) {
    const { default: worker } = await import(`../src/worker.mjs?opened${++n}`), w = { rows: [], sent: [], said: 0 };
    const env = { ...(bound ? { ANALYTICS: { writeDataPoint: (x) => w.rows.push(x) } } : {}), ASSETS: { fetch: async (r) => { const f = new URL(r.url ?? r).pathname; return existsSync(join(PUBLIC, f)) ? new Response(readFileSync(join(PUBLIC, f))) : new Response("no", { status: 500 }); } } };
    w.open = async (body, headers = {}, base = O) => {
        const waits = [], real = globalThis.fetch, logs = {};
        globalThis.fetch = async (u, i) => { w.sent.push({ to: String(u), headers: i.headers, body: JSON.parse(i.body) }); if (!answer) throw new Error("down"); return new Response(null, { status: answer }); };
        for (const k of ["log", "warn", "error", "info"]) { logs[k] = console[k]; console[k] = () => { w.said++; }; }
        try {
            const r = await worker.fetch(new Request(`${base}/opened`, { method: "POST", headers: { origin: base, "user-agent": PHONE, "cf-connecting-ip": "203.0.113.9", "cf-ipcountry": "KH", referer: "https://x.example/", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }), env, { waitUntil: (p) => waits.push(p) });
            await Promise.all(waits); assert.equal(r.status, 204); assert.equal(r.headers.get("set-cookie"), null);
        } finally { globalThis.fetch = real; Object.assign(console, logs); }
        return w.sent.splice(0);
    };
    return w;
}
const PAPER = { page: "/read/the-water-cycle", zone: "Asia/Phnom_Penh" };

test("a paper opened: the page, its language and the time zone go to the counter, and nothing else at all", async () => {
    const w = await world(), [one, ...more] = await w.open(PAPER); assert.equal(more.length, 0);
    assert.equal(one.to, "https://thonly.org/api/track");
    assert.deepEqual(one.body, { event: "page_view", location: "Asia/Phnom_Penh", data: { path: "/read/the-water-cycle", lang: "en" } });
    assert.ok(!/iPhone|Safari|203\.0\.113|x\.example|"KH"/.test(JSON.stringify(one)), "the reader's browser, address or country went along");
    assert.ok(!NON_HUMAN.test(JSON.stringify(one.headers)), "our own name would be taken for a machine's"); assert.match(JSON.stringify(one.headers), /corpus\.333\.eco pages/);
    assert.deepEqual([w.rows.length, w.said], [0, 0]);
    const [km] = await w.open({ page: "/km/", zone: "Asia/Phnom_Penh" }); assert.deepEqual(km.body.data, { path: "/km/", lang: "km" });
    for (const page of ["/", "/shelf/essays", "/km/shelf/letters", "/km/read/zero-point-game"]) assert.equal((await w.open({ page, zone: "" })).length, 1, page);
});
test("an administrator's visit is marked, a stranger's and a look-alike cookie's are not", async () => {
    const w = await world(), mark = async (cookie) => (await w.open(PAPER, cookie ? { cookie } : {}))[0].body.admin;
    for (const c of ["ma-admin=1", "a=b; ma-admin=1; c=d"]) assert.equal(await mark(c), true, c);
    for (const c of [null, "ma-admin=10", "xma-admin=1", "ma-admin=0", "a=ma-admin=1x"]) assert.equal(await mark(c), undefined, String(c));
});
test("nothing is passed on for a search, a page that isn't here, the policy, a machine, another site, a preview or a test", async () => {
    const w = await world(), none = async (why, ...a) => assert.deepEqual(await w.open(...a), [], why);
    for (const page of ["/search", "/km/search", "/privacy", "/nope", "/read/nope", "/read/constructor", "/read/the-water-cycle#find=words", "/read/the-water-cycle?x=1", "/library.css", "//x.example", "/og-en.png", "", null, 7, { a: 1 }]) await none(String(page), { page, zone: "Asia/Phnom_Penh" });
    for (const body of ["", "x", "null", "[]", `{"page":"/"${" ".repeat(600)}}`]) await none(body.slice(0, 9), body);
    for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1)", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.0.0", "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0 Safari/537.36", ""]) await none(ua, PAPER, { "user-agent": ua });
    await none("another site", PAPER, { origin: "https://x.example" }); await none("another site", PAPER, { "sec-fetch-site": "cross-site" });
    await none("a preview", PAPER, {}, "https://corpus-333-eco.x.workers.dev");
    assert.deepEqual(await (await world({ bound: false })).open(PAPER), [], "no binding, so a test or a local run");
    assert.deepEqual([w.rows.length, w.said], [0, 0]); assert.equal((await w.open(PAPER)).length, 1, "the control");
    assert.equal((await w.open({ ...PAPER, zone: "<b>x y</b>" }))[0].body.location, "");
});
test("a count that can't be delivered leaves a note that it failed, without the page", async () => {
    for (const answer of [403, 0]) { const w = await world({ answer }); await w.open(PAPER); assert.equal(w.rows.length, 1); assert.equal(w.rows[0].doubles[1], 1); assert.ok(!JSON.stringify(w.rows).includes("water")); }
});
test("the page tells only its path, once it is seen, and never on the way to its Khmer twin", () => {
    const app = readFileSync(join(HERE, "../site/app.js"), "utf8"), head = readFileSync(join(HERE, "../site/head.js"), "utf8"), told = app.slice(app.indexOf("const tell"));
    assert.match(told, /page: location\.pathname, zone/); assert.ok(!/location\.(href|hash|search)|referrer|userAgent|localStorage|cookie/.test(told)); assert.match(told, /navigator\.webdriver/);
    assert.match(head, /dataset\.leaving = "1", location\.replace/); assert.ok(!/["'`]\/opened/.test(readFileSync(join(HERE, "../../src/reader/page.mjs"), "utf8")), "the chat's screen has no counter"); assert.match(told, /"\/opened"/);
});
test("the rule for machines is the one thonly.org ships", (t) => {
    const f = resolve(HERE, "../../../../../TH/thonly.org/thonly.org/functions/src/track.ts"); if (!existsSync(f)) return t.skip("thonly.org is not checked out here");
    const s = readFileSync(f, "utf8"); assert.equal(String(NON_HUMAN), /const NON_HUMAN =\s*(\/.*?\/i);/s.exec(s)[1]);
    const theirs = new Function("plain", "plainN", `${/\/\/ <outdated-browser>[^\n]*\n([\s\S]*?)\/\/ <\/outdated-browser>/.exec(s)[1]}\nreturn outdatedBrowser;`)((x) => x, (x) => x);
    for (const v of [100, 140, 150, 152, 153, 154, 155, 160]) for (const os of ["Windows NT 10.0", "Linux; Android 14"]) for (const at of [Date.UTC(2026, 11, 24), Date.UTC(2027, 5, 1)]) { const ua = `Mozilla/5.0 (${os}) Chrome/${v}.0.0.0 Safari/537.36`; assert.equal(outdatedBrowser(ua, at), theirs(ua, at), `${ua} ${at}`); }
});
