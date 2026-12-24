// The open paper: its page on the web, and what is written down when it is open on a screen in a chat. Run after `npm run sync`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { locate } from "../../src/reader/find.mjs";
import { factsOf } from "../../src/reader/papers.mjs";
import { anchor, renderPaper } from "../../src/reader/render.mjs";

const PUBLIC = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "public"), O = "https://corpus.333.eco";
const site = JSON.parse(readFileSync(join(PUBLIC, "site/site.json"), "utf8")), index = JSON.parse(readFileSync(join(PUBLIC, "corpus.json"), "utf8"));
let n = 0;
async function world({ missing = () => false } = {}) {
    const { default: worker } = await import(`../src/worker.mjs?reader${++n}`), w = { rows: [], sent: 0, said: 0 };
    const env = { ANALYTICS: { writeDataPoint: (x) => w.rows.push(x) }, ASSETS: { fetch: async (r) => { const f = new URL(r.url ?? r).pathname; return missing(f) || !existsSync(join(PUBLIC, f)) ? new Response("no", { status: 500 }) : new Response(readFileSync(join(PUBLIC, f))); } } };
    w.go = async (path, init = {}) => {
        const waits = [], real = globalThis.fetch, logs = {}; globalThis.fetch = async () => { w.sent++; return new Response("ok"); };
        for (const k of ["log", "warn", "error", "info"]) { logs[k] = console[k]; console[k] = () => { w.said++; }; }
        try { const r = await worker.fetch(new Request(O + path, init), env, { waitUntil: (p) => waits.push(p) }), text = await r.text(); await Promise.all(waits); return { status: r.status, h: r.headers, text }; } finally { globalThis.fetch = real; Object.assign(console, logs); }
    };
    w.call = async (name, args) => JSON.parse((await w.go("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).text);
    w.count = () => [w.rows.length, w.sent, w.said];
    return w;
}

test("what a person does on the screen in a chat is written down nowhere, whether it works or not", async () => {
    const tries = [{ slug: "the-water-cycle" }, { slug: "the-water-cycle", part: 1 }, { slug: "no-such-paper" }, { query: "gratitude" }, { query: "zzunfindablezz" }, { shelf: "letters" }, {}, undefined];
    for (const missing of [undefined, (f) => f === "/corpus.json"]) {
        const w = await world({ missing });
        for (const a of tries) await w.call("reader", a);
        assert.deepEqual(w.count(), [0, 0, 0]);
        await w.call("show_paper", { slug: "the-water-cycle" }); // the control: the assistant's own request is counted, and an outage is noted
        assert.ok(w.rows.length > 0); assert.equal(w.sent, missing ? 1 : 0);
    }
});
test("what an assistant asks to be shown is counted like any other request, and only a search that finds nothing keeps its words", async () => {
    const w = await world(), row = () => w.rows.at(-1);
    await w.call("show_paper", { slug: "the-water-cycle", find: "the river" }); assert.deepEqual([row().blobs[2], row().blobs[3], row().blobs[7], row().doubles[0]], ["show_paper", "the-water-cycle", "", 1]);
    assert.ok(!JSON.stringify(row()).includes("the river"));
    await w.call("show_papers", { query: "gratitude" }); assert.equal(row().blobs[7], ""); assert.ok(row().doubles[0] > 5); assert.ok(!JSON.stringify(row()).includes("gratitude"));
    await w.call("show_papers", { query: "zzunfindablezz" }); assert.deepEqual([row().blobs[7], row().doubles[0]], ["zzunfindablezz", 0]);
    await w.call("show_paper", { slug: "nope" }); assert.equal(row().doubles[1], 1);
});
test("show_paper says whether the words are there, and its link marks them", async () => {
    const w = await world(), say = async (find) => (await w.call("show_paper", { slug: "the-water-cycle", find })).result.content[0].text;
    assert.match(await say("river that reverses its course"), /These words are in this paper\.[\s\S]*\/read\/the-water-cycle#find=river%20that/);
    assert.match(await say("river that doubles its course"), /These words are not in this paper, as written\./);
});
test("a paper that isn't archived yet is shown to a person in the chat, marked, and given to the assistant by nothing else", async () => {
    const w = await world(), said = async (name, args) => (await w.call(name, args)).result, held = index.held; assert.ok(held.length > 0, "no held paper to test with");
    for (const d of held) {
        const card = (await said("show_paper", { slug: d.slug })).content[0].text; assert.match(card, /^Not yet archived\.$/m); assert.match(card, /don't quote it/); assert.ok(card.includes(`${O}/read/${d.slug}`)); assert.ok(!/get_document|explorer\.333\.eco/.test(card));
        const first = JSON.parse((await said("reader", { slug: d.slug })).content[0].text); assert.equal(first.paper.h, 1); assert.match(first.note, /person's screen only/); assert.ok(d.text.startsWith(first.text));
        assert.ok((await said("get_document", { slug: d.slug })).isError, d.slug); assert.ok((await w.go(`/read/${d.slug}`)).text.includes(d.provenance.sha256), "the site and the chat show one text");
    }
    const done = (await said("show_paper", { slug: "the-water-cycle" })).content[0].text; assert.ok(!/Not yet archived/.test(done)); assert.match(done, /get_document/); // the control
    assert.equal(JSON.parse((await said("reader", { slug: "the-water-cycle" })).content[0].text).note, undefined);
});
test("the parts the chat draws with say it too: under the title, and its public file in place of B-Explorer's check", async () => {
    const { about, cover } = await import("../../src/reader/view.mjs"), { heldFacts } = await import("../../src/reader/papers.mjs"), d = index.held[0], p = heldFacts(d);
    assert.match(cover(p, "en"), /Not yet archived/); assert.ok(!/explorer\.333\.eco/.test(about(p, "en", true))); assert.ok(about(p, "en", true).includes(`href="${p.src}"`)); assert.match(p.src, /^https:\/\/github\.com\/.*\.md$/);
    const q = factsOf(index.documents[0]); assert.ok(!/Not yet archived/.test(cover(q, "en"))); assert.match(about(q, "en", true), /explorer\.333\.eco/);
});
test("a paper's page: its own words, its own numbers, its own page for search engines, this page's address to share", async () => {
    const w = await world();
    for (const slug of ["the-water-cycle", "zero-point-game"]) for (const at of ["", "/km"]) {
        const d = index.documents.find((x) => x.slug === slug), p = factsOf(d), r = await w.go(`${at}/read/${slug}`); assert.equal(r.status, 200);
        const { html } = renderPaper(d.text, { home: p.u, title: p.t }); assert.ok(r.text.includes(html.slice(0, 2000).split('aria-label=""')[0]));
        assert.ok(r.text.includes(`<link rel="canonical" href="${p.u}">`)); assert.ok(r.text.includes(`og:url" content="${O}${at}/read/${slug}"`)); assert.ok(r.text.includes(p.sha)); assert.ok(!r.text.includes("hreflang")); assert.ok(!r.text.includes("noindex"));
        assert.equal(r.text.includes('class="lang"'), at === "/km", "a Khmer page says the paper itself is in English");
    }
    assert.deepEqual(w.count(), [0, 0, 0]);
    assert.ok(!(await w.go("/sitemap.xml")).text.includes("/read/"));
});
test("every paper has a page in both languages, one that isn't archived yet too, and none sends its reader elsewhere", async () => {
    const w = await world();
    for (const p of site.papers) for (const at of ["", "/km"]) assert.ok(site.files[`${at}/read/${p.g}`], p.g);
    const held = site.papers.find((p) => p.h);
    if (held) for (const [at, said] of [["", "Not yet archived"], ["/km", "មិនទាន់ដាក់ក្នុងបណ្ណសារ"]]) {
        const r = await w.go(`${at}/read/${held.g}`), cover = /<section class="cover .*?<\/section>/s.exec(r.text)[0];
        assert.equal(r.status, 200); assert.ok(cover.includes(said)); assert.ok(r.text.includes(`<link rel="canonical" href="${held.u}">`));
        assert.ok(!/explorer\.333\.eco\/corpus\//.test(r.text) && !/Kept at Zenodo/.test(r.text), "no check or copy it doesn't have"); assert.match(r.text, /href="https:\/\/github\.com\/[^"]+\.md"/);
    }
    assert.ok(!(await w.go("/read/the-water-cycle")).text.includes("Not yet archived"));
    for (const [p, words] of [["/read/nope", "There's no paper here"], ["/km/read/nope", "គ្មាន"], ["/read/constructor", "There's no paper here"]]) { const r = await w.go(p); assert.equal(r.status, 404); assert.ok(r.text.includes(words)); assert.match(r.text, /noindex/); }
    assert.equal((await w.go("/read/the-water-cycle/")).h.get("location"), "/read/the-water-cycle");
});
test("a paper whose file can't be read says so, and offers another try", async () => {
    const w = await world({ missing: (f) => f.includes("/read/") }), r = await w.go("/read/the-water-cycle"); assert.equal(r.status, 503); assert.match(r.text, /The paper didn't load[\s\S]*href="\/read\/the-water-cycle"/); assert.deepEqual(w.count(), [0, 0, 0]);
});
test("a home, shelf and search card opens the reader, never another site", async () => {
    const w = await world(), home = (await w.go("/")).text, km = (await w.go("/km/")).text;
    for (const p of site.papers) for (const [at, t] of [["", home], ["/km", km]]) { assert.ok(t.includes(`href="${at}/read/${p.g}"`), p.g); }
    for (const t of [home, km]) for (const [card] of t.matchAll(/<a class="(?:b |tag")[^>]*>/g)) assert.match(card, /href="(\/km)?\/read\//, "a card that leaves this site");
    for (const s of new Set(site.papers.map((p) => p.s))) { const t = (await w.go(`/shelf/${s}`)).text; for (const p of site.papers.filter((x) => x.s === s)) assert.ok(t.includes(`href="/read/${p.g}"`), p.g); }
});
test("nothing in a paper can run, or lead anywhere but the Web, a letter or the paper itself", () => {
    const bad = ["<script>alert(1)</script>", '<img src=x onerror="1">', "[a](javascript:alert(1))", "[a](data:text/html,x)", '[a](https://x.example/"onmouseover="1)', "<https://x.example/\"><b>>", "`<b>`", "| <b> | [x](JaVaScRiPt:1) |\n|---|---|\n| <i>a</i> | b |", "# <b>x</b>", "[SCAFFOLD <b>] y", "\ue0000\ue001"];
    for (const t of bad) {
        const { html } = renderPaper(t, { title: "t", home: "https://thonly.org/" }), tags = [...html.matchAll(/<\/?([a-z0-9]+)([^>]*)>/gi)];
        for (const [all, name, rest] of tags) { assert.match(name, /^(p|a|em|strong|code|pre|h[2-6]|ul|ol|li|hr|blockquote|table|thead|tbody|tr|th|td|sub|sup|div|span)$/, t); assert.ok(!/\son\w+=/.test(rest.replace(/"[^"]*"/g, '""')), `${t} → ${all}`); }
        for (const [, to] of html.matchAll(/href="([^"]*)"/g)) assert.match(to, /^(https?:|mailto:|#)/, t);
    }
});
test("italics and bold nest as they were written", () => {
    const is = (t, h) => assert.equal(renderPaper(t).html, `<p>${h}</p>`, t);
    is("*a *b* c*", "<em>a <em>b</em> c</em>"); is("**a / *b***", "<strong>a / <em>b</em></strong>"); is("***a***", "<em><strong>a</strong></em>"); is("*(a \"b *c* d.\" e.)*", "<em>(a &quot;b <em>c</em> d.&quot; e.)</em>");
    is("*on* bank *and* banker*. It is law.*", "<em>on</em> bank <em>and</em> banker<em>. It is law.</em>"); is("a 2026*/x, b 2026*/y", "a 2026*/x, b 2026*/y");
    is("snake_case_name and 2 * 3 * 4", "snake_case_name and 2 * 3 * 4"); is("web/2026*/x and *Wallpaper\\**", "web/2026*/x and <em>Wallpaper*</em>"); is("__a__ _b_", "<strong>a</strong> <em>b</em>");
});
test("a list keeps the number its author wrote, and a heading the address papers use", () => {
    assert.match(renderPaper("26. a\n27. b\n\ntext\n\n28. c").html, /value="26".*value="27"[\s\S]*value="28"/);
    assert.equal(anchor("2 · The State of Theravāda"), "2--the-state-of-theravada");
});
test("quoted words are found across a line break, other quotation marks and an accent, and a changed word is not", () => {
    const t = "He said, “the river — it reverses”\nits course at Tonlé Sap.";
    for (const q of ['said, "the river - it reverses"', "reverses” its course at tonle sap", "“the river — it reverses”"]) assert.equal(locate(t, q).length, 1, q);
    for (const q of ["the river turns", "", "—", "   "]) assert.equal(locate(t, q).length, 0, q);
    const [a, b] = locate(t, "tonle sap")[0]; assert.equal(t.slice(a, b), "Tonlé Sap");
});
