// The web pages, driven through the Worker itself with stand-ins for its files and its counter. Run after `npm run sync`.
// ⭐ Each "nothing is written down" test has a control beside it: the same stand-ins, seen to catch a row when an assistant calls.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PUBLIC = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "public"), O = "https://corpus.333.eco";
let n = 0;
/** A fresh Worker each time (its corpus is memoized per module), with every write it could make caught. */
async function world({ breakCorpus = false } = {}) {
    const { default: worker } = await import(`../src/worker.mjs?${++n}`);
    const w = { rows: [], sent: [], asked: [], said: [] };
    const env = {
        ANALYTICS: { writeDataPoint: (x) => w.rows.push(x) },
        ASSETS: { fetch: async (r) => {
            const f = new URL(r.url ?? r).pathname; w.asked.push(f);
            if ((breakCorpus && f === "/corpus.json") || !existsSync(join(PUBLIC, f))) return new Response("no", { status: 500 });
            return new Response(readFileSync(join(PUBLIC, f)), { headers: { etag: '"x"' } });
        } }
    };
    w.go = async (path, init = {}) => {
        const waits = [], real = { fetch: globalThis.fetch }, logs = {};
        globalThis.fetch = async (u, i) => { w.sent.push([String(u), i?.body]); return new Response("ok"); };
        for (const k of ["log", "warn", "error", "info"]) { logs[k] = console[k]; console[k] = (...a) => w.said.push(a.join(" ")); }
        try { const r = await worker.fetch(new Request(O + path, init), env, { waitUntil: (p) => waits.push(p), passThroughOnException() {} }); const text = await r.text(); await Promise.all(waits); return { status: r.status, h: r.headers, text }; }
        finally { globalThis.fetch = real.fetch; Object.assign(console, logs); }
    };
    return w;
}
const ask = (q, path = "/search") => [path, { method: "POST", body: new URLSearchParams({ q }) }];
const mcp = (method, params) => ["/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }];
const quiet = (w) => assert.deepEqual([w.rows.length, w.sent.length, w.said.length], [0, 0, 0]);
const site = JSON.parse(readFileSync(join(PUBLIC, "site/site.json"), "utf8"));

test("a visit to any page writes nothing down and never loads the corpus", async () => {
    const w = await world();
    for (const p of [...Object.keys(site.files), "/nope", "/km/nope", "/search", "/shelf/essays/"]) { const r = await w.go(p); assert.ok([200, 404, 308].includes(r.status), `${p} ${r.status}`); }
    quiet(w); assert.ok(!w.asked.includes("/corpus.json"));
    await w.go(...mcp("tools/call", { name: "search_corpus", arguments: { query: "gratitude" } })); // the control
    assert.ok(w.rows.length > 0, "the stand-in counter sees nothing at all");
});
test("a search on the page leaves no trace: found, not found, and when the library can't be loaded", async () => {
    for (const o of [{}, { breakCorpus: true }]) {
        const w = await world(o);
        for (const q of ["gratitude", "zzunfindablezz", "<b>x</b>", "!!!"]) { const r = await w.go(...ask(q)); assert.equal(r.status, o.breakCorpus ? 503 : 200, q); }
        quiet(w);
    }
    // The page list itself missing: site.mjs keeps it in memory, so it is loaded fresh here.
    const { siteSearch } = await import("../src/site.mjs?fresh"), url = new URL(`${O}/search`);
    const r = await siteSearch(new Request(url, ask("gratitude")[1]), url, { ASSETS: { fetch: async () => new Response("", { status: 500 }) } }, () => assert.fail("asked for the corpus"));
    assert.equal(r.status, 503); assert.ok(!(await r.text()).includes("gratitude"));
    const miss = await world(); await miss.go(...mcp("tools/call", { name: "search_corpus", arguments: { query: "zzunfindablezz" } }));
    assert.ok(JSON.stringify(miss.rows).includes("zzunfindablezz"), "control: an assistant's search that finds nothing IS kept, as the policy says");
});
test("results: every paper that holds the words, newest first, escaped, and held papers by title only", async () => {
    const w = await world(), r = await w.go(...ask("gratitude")), got = [...r.text.matchAll(/<li><a href="([^"]+)"/g)].map((m) => m[1]);
    const order = site.papers.map((p) => (p.h ? p.u : `/read/${p.g}`)).filter((u) => got.includes(u));
    assert.ok(got.length > 10, "cut to ten"); assert.deepEqual(got, order);
    const held = site.papers.find((p) => p.h);
    if (held) assert.match((await w.go(...ask(held.t.split(/[:—]/)[0].trim()))).text, /class="pill">Not yet archived/);
    const x = (await w.go(...ask('<img src=x onerror="1">'))).text; assert.ok(!x.includes("<img src=x"));
    // A name with its mark: written small in the text, untouched in the box and in a book's own attributes.
    const ma = await w.go(...ask("Miss Aquarius℠")); assert.ok(ma.text.includes('value="Miss Aquarius℠"')); assert.match(ma.text, /<span class="sm">℠/);
    const { home, page } = await import("../site/templates.mjs"), odd = { ...site.papers[0], t: "Letters to Miss Aquarius℠" };
    const shelf = page({ lang: "en", path: "/", main: home([odd, ...site.papers.slice(1)], "en"), files: site.names }); assert.ok(shelf.includes('title="Letters to Miss Aquarius℠"')); assert.ok(!/="[^"]*<span/.test(shelf));
    assert.match((await w.go(...ask("metta"))).text, /<mark>mettā/i);
    assert.match((await w.go(...ask("មិនមាន", "/km/search"))).text, /<html lang="km"/);
    assert.equal((await w.go(...ask("   "))).status, 303);
    assert.ok((await w.go(...ask("a".repeat(5000)))).text.length < 20000);
});
test("the shelf refuses a list that is not newest first", async () => {
    const { searchFound } = await import("../site/templates.mjs"), [a, b] = [site.papers[0], site.papers.at(-1)];
    assert.throws(() => searchFound([b, a], "en", "x"), /newest first/); assert.ok(searchFound([a, b], "en", "x"));
});
test("the server's own addresses answer as before", async () => {
    const w = await world(), J = { headers: { accept: "application/json" } };
    const root = await w.go("/", J); assert.equal(JSON.parse(root.text).endpoint, `${O}/mcp`); assert.equal(w.rows.length, 1); assert.match(root.h.get("vary"), /accept/i);
    assert.equal((await w.go("/about.json")).text, root.text); assert.equal(w.rows.length, 1, "/about.json is not written down");
    assert.equal((await w.go("/mcp")).status, 405); assert.equal((await w.go("/mcp", { method: "HEAD" })).status, 405);
    for (const p of ["/", "/anything"]) assert.equal(JSON.parse((await w.go(p, mcp("ping")[1])).text).id, 1, `POST ${p}`);
    const nope = await w.go("/nope", J); assert.equal(nope.status, 404); assert.equal(JSON.parse(nope.text).error, "not found");
    assert.equal((await w.go("/corpus.json")).status, 404); assert.equal((await w.go("/site/site.json")).status, 404); assert.equal((await w.go("/constructor")).status, 404);
});
test("a link preview (any Accept, or none) gets the page; HEAD gets its headers and writes nothing", async () => {
    const w = await world();
    for (const a of ["*/*", "", "text/html,application/json"]) assert.match((await w.go("/", { headers: { accept: a } })).text, /og:image" content="https:\/\/corpus\.333\.eco\/og-en\.png/);
    const h = await w.go("/", { method: "HEAD" }); assert.deepEqual([h.status, h.text], [200, ""]); assert.match(h.h.get("content-security-policy"), /default-src 'none'/);
    await w.go("/manifest.json", { method: "HEAD" }); quiet(w);
    assert.equal(h.h.get("x-robots-tag"), null);
    const { sitePage } = await import("../src/site.mjs"), url = new URL("https://x.workers.dev/nope"); // a preview is not for search engines
    assert.equal((await sitePage(new Request(url), url, { ASSETS: { fetch: async () => new Response(JSON.stringify(site)) } })).headers.get("x-robots-tag"), "noindex");
});

test("the footer names the founder and the CEO, each linked, and says whose CEO", async () => {
  const { WORDS } = await import("../site/words.mjs");
  const { readFileSync } = await import("node:fs");
  for (const lang of ["en", "km"]) {
    const foot = readFileSync(new URL(`../public/site/pages/home.${lang}.html`, import.meta.url), "utf8").match(/<footer>[\s\S]*?<\/footer>/)[0];
    assert.match(foot, /<a href="https:\/\/thonly\.org\/">Thon Ly<\/a>/);
    assert.match(foot, /<a href="https:\/\/missaquarius\.org\/">Miss Aquarius<\/a>/);
    assert.ok(foot.includes(WORDS[lang].f2[1]) && WORDS[lang].f2[1].includes("HeartBank®"));
  }
});
