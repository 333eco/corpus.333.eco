#!/usr/bin/env node
// Do the two surfaces answer the same way?
//
// ⭐ WHY THIS EXISTS. worker.mjs opens by claiming "Same tools, same provenance
// envelope, same refusal to summarise as the local stdio server one directory up."
// That was true and entirely unenforced: the two files kept separate TOOLS arrays,
// so the claim held only for as long as someone remembered it.
//
// ⚠️⚠️ IT USED TO READ SOURCE TEXT, AND THAT WAS TWO BUGS AND A BLIND SPOT.
// It regexed the files for `^\s{8}name: "…"`, brace-matched `capabilities: {`,
// and `^\s{4}"method/name":`. Consequences, all of them recorded in its own
// comments before this rewrite:
//
//   1. It was COUPLED TO INDENTATION. Moving a tool one nesting level, or
//      running a formatter, made tools invisible to it.
//   2. It silently dropped to reporting THREE tools when the base definitions
//      moved into a shared module — and it PASSED, because a parity checker that
//      under-reports agrees with itself.
//   3. Its capabilities regex stopped at the first nested `}`, so three
//      capabilities read as two.
//   4. It never compared INPUT SCHEMAS at all, so an argument added to one
//      surface only — exactly what happened when `voice` landed — would pass.
//
// ⛔⛔ (2) IS THE ONE THAT MATTERS AND IT WAS NEVER FIXED, only patched: adding
// the shared files to the scan list cured that instance and left the class open.
// A PURE DIFFERENCE TEST CANNOT CATCH A FAILURE THAT HITS BOTH SURFACES
// SYMMETRICALLY. So this version does two things instead of one:
//
//   • it DRIVES both servers with real JSON-RPC and deep-compares the answers,
//     which makes input schemas, annotations and prompt arguments free rather
//     than four more hand-written comparisons; and
//   • it asserts ABSOLUTES — a minimum tool count and the known core names — so
//     "both surfaces returned almost nothing" fails instead of passing.
//
// ⚠️ Descriptions of serverInfo and instructions legitimately differ between the
// surfaces and are not compared. Tool descriptions ARE compared: since 2026-09
// their facet enumerations are derived from the same pinned corpus, so a
// difference there means the two are serving different data.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = resolve(HERE, "..");

// The handshake plus every discovery method a client uses to learn what a server
// can do. `initialize` first, because both surfaces gate on protocol version.
const CALLS = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check-parity", version: "1" } } },
    { id: 2, method: "tools/list" },
    { id: 3, method: "prompts/list" },
    { id: 4, method: "resources/templates/list" }
];

/* ------------------------------------------------------------------ stdio --- */

async function askStdio() {
    const child = spawn("node", [join(BASE, "src", "server.mjs")], {
        stdio: ["pipe", "pipe", "inherit"]
    });
    const out = [];
    child.stdout.on("data", (b) => out.push(b));
    for (const c of CALLS) child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...c }) + "\n");
    child.stdin.end();
    await new Promise((ok, no) => {
        child.on("exit", ok);
        child.on("error", no);
    });
    const byId = {};
    for (const line of Buffer.concat(out).toString().split("\n")) {
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        if (m.id) byId[m.id] = m.result;
    }
    return byId;
}

/* ----------------------------------------------------------------- worker --- */
//
// In-process rather than through wrangler: the worker is a plain ES module whose
// only binding is ASSETS, and the asset it fetches is the corpus this repo just
// built. Stubbing that is honest — it is the same file the deployed worker is
// pinned to — and it keeps the check runnable in CI with no network.

async function askWorker() {
    const mod = await import(join(BASE, "worker", "src", "worker.mjs"));
    const corpus = await readFile(join(BASE, "dist", "corpus.json"), "utf8");
    const env = {
        ASSETS: { fetch: async () => new Response(corpus, { status: 200 }) }
    };
    const ctx = { waitUntil() {} };
    const byId = {};
    for (const c of CALLS) {
        const res = await mod.default.fetch(
            new Request("https://corpus.333.eco/mcp", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", ...c })
            }),
            env,
            ctx
        );
        const body = await res.json();
        byId[c.id] = body.result;
    }
    return byId;
}

/* ---------------------------------------------------------------- compare --- */

const stable = (v) => JSON.stringify(v, Object.keys(v ?? {}).sort ? undefined : undefined);
const sortByName = (a) => [...(a ?? [])].sort((x, y) => x.name.localeCompare(y.name));

let ok = true;
const fail = (what, why) => {
    ok = false;
    console.error(`check-parity: ${what}`);
    if (why) console.error(`  ${why}`);
};

const [L, R] = await Promise.all([askStdio(), askWorker()]);

// ── absolutes, first ────────────────────────────────────────────────────────
// ⛔ THE POINT OF THIS SECTION. Everything below it is a difference test, and a
// difference test is blind to a failure that lands on both surfaces at once —
// which is precisely what happened when this file quietly began reporting three
// tools. These assertions are about the WORLD, not about agreement.
const CORE_TOOLS = ["search_corpus", "get_document", "list_documents"];
for (const [label, r] of [["stdio", L], ["worker", R]]) {
    const names = (r[2]?.tools ?? []).map((t) => t.name);
    if (names.length < CORE_TOOLS.length)
        fail(`${label} advertises ${names.length} tools`, "Fewer than the base set. A checker that under-reports passes; this is the guard against that.");
    for (const n of CORE_TOOLS)
        if (!names.includes(n)) fail(`${label} is missing the ${n} tool`);
    if (!r[1]?.capabilities?.tools) fail(`${label} does not declare the tools capability`);
    if (!(r[4]?.resourceTemplates ?? []).length) fail(`${label} advertises no resource template`);
}

// ── agreement ───────────────────────────────────────────────────────────────
const checks = [
    ["declared capabilities", Object.keys(L[1]?.capabilities ?? {}).sort(), Object.keys(R[1]?.capabilities ?? {}).sort(),
     "A capability declared on one surface only makes the other look less able than it is — or promises what it cannot do."],
    ["protocol version", [L[1]?.protocolVersion], [R[1]?.protocolVersion],
     "A client negotiates on this; two answers means two different servers."],
    ["tools", sortByName(L[2]?.tools), sortByName(R[2]?.tools),
     "Names, descriptions, annotations and INPUT SCHEMAS. A client picks a tool by name and calls it by schema, so an argument on one surface only fails only in production."],
    ["prompts", sortByName(L[3]?.prompts), sortByName(R[3]?.prompts),
     "Including argument names: a prompt argument that exists on one surface is a client error on the other."],
    ["resource templates", sortByName(L[4]?.resourceTemplates), sortByName(R[4]?.resourceTemplates),
     "The URI template is how a client addresses every document."]
];

for (const [label, a, b, why] of checks) {
    const A = JSON.stringify(a, null, 1);
    const B = JSON.stringify(b, null, 1);
    if (A === B) continue;
    fail(`the two surfaces do not agree on ${label}.`, why);
    // Name the first differing entry rather than printing two large blobs.
    const al = Array.isArray(a) ? a : [];
    const bl = Array.isArray(b) ? b : [];
    const names = [...new Set([...al, ...bl].map((x) => x?.name ?? String(x)))];
    for (const n of names) {
        const x = JSON.stringify(al.find((i) => (i?.name ?? String(i)) === n) ?? null, null, 1);
        const y = JSON.stringify(bl.find((i) => (i?.name ?? String(i)) === n) ?? null, null, 1);
        if (x !== y) {
            console.error(`  first difference: ${n}`);
            console.error(`    stdio : ${x?.slice(0, 400)}`);
            console.error(`    worker: ${y?.slice(0, 400)}`);
            break;
        }
    }
}

/* ------------------------------------------------------------- tool calls ---
   ⭐ THE ADVERTISEMENTS AGREEING SAYS NOTHING ABOUT THE ANSWERS. Dispatch is written
   twice — once per surface — so the same call is made on both and the RESULTS are
   compared. Then read_documents is held to absolutes, because paging is the kind of
   code that loses a document at a page boundary on both surfaces at once. */


const corpusText = await readFile(join(BASE, "dist", "corpus.json"), "utf8");
const corpusJson = JSON.parse(corpusText);
const letter = corpusJson.documents.find((d) => d.category === "letters")?.slug;

// A fresh module instance per corpus: the worker memoises its corpus per isolate,
// and an import is cached, so a tampered corpus needs its own copy of the module.
let instance = 0;
async function workerOver(text) {
    const mod = await import(pathToFileURL(join(BASE, "worker", "src", "worker.mjs")).href + `?i=${++instance}`);
    const env = { ASSETS: { fetch: async () => new Response(text, { status: 200 }) } };
    let id = 100;
    return async (method, params) => {
        const res = await mod.default.fetch(
            new Request("https://corpus.333.eco/mcp", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params })
            }),
            env,
            { waitUntil() {} }
        );
        return res.json();
    };
}

async function stdioAnswers(calls) {
    const child = spawn("node", [join(BASE, "src", "server.mjs")], { stdio: ["pipe", "pipe", "ignore"] });
    const out = [];
    child.stdout.on("data", (b) => out.push(b));
    calls.forEach((c, i) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: c.method, params: c.params }) + "\n"));
    child.stdin.end();
    await new Promise((done) => child.on("exit", done));
    const byId = {};
    for (const line of Buffer.concat(out).toString().split("\n")) if (line.trim()) { const m = JSON.parse(line); byId[m.id] = m; }
    return calls.map((_, i) => byId[i + 1]);
}

const tool = (name, args) => ({ method: "tools/call", params: { name, arguments: args } });
const waiting = JSON.parse(corpusText).held[0];
const { READER_URI } = await import(pathToFileURL(join(BASE, "src", "reader", "page.mjs")).href);
const SAME = [
    ["show_paper", tool("show_paper", { slug: letter })],
    ["show_paper, words that are there", tool("show_paper", { slug: "the-water-cycle", find: "the river that reverses its course" })],
    ["show_paper, unknown slug", tool("show_paper", { slug: "no-such-document" })],
    ...(waiting ? [["show_paper, not archived yet", tool("show_paper", { slug: waiting.slug, find: waiting.title })], ["reader, not archived yet", tool("reader", { slug: waiting.slug })], ["get_document, not archived yet", tool("get_document", { slug: waiting.slug })]] : []),
    ["show_papers, a shelf", tool("show_papers", { shelf: "letters" })],
    ["show_papers, a search", tool("show_papers", { query: "metta" })],
    ["show_papers, a miss", tool("show_papers", { query: "zzqx-nowhere" })],
    ["show_papers, neither", tool("show_papers", {})],
    ["reader, a paper", tool("reader", { slug: letter })],
    ["reader, a part too far", tool("reader", { slug: letter, part: 99 })],
    ["reader, a shelf", tool("reader", { shelf: "essays" })],
    ["the screen's page", { method: "resources/read", params: { uri: READER_URI } }],
    ["search_corpus, folded", tool("search_corpus", { query: "metta", limit: 3 })],
    ["search_corpus, a miss", tool("search_corpus", { query: "no-such-term-anywhere zzqx" })],
    ["list_documents, filtered", tool("list_documents", { category: "letters" })],
    ["read_documents, a small page", tool("read_documents", { category: "letters", max_bytes: 20000 })],
    ["read_documents, unknown slug", tool("read_documents", { slugs: ["no-such-document"] })],
    ["check_passage, served", tool("check_passage", { passage: "The river I have chosen for this is the Tonlé Sap" })],
    ["get_document", tool("get_document", { slug: letter })],
    ["resources/read", { method: "resources/read", params: { uri: `corpus://${letter}` } }]
];
{
    const worker = await workerOver(corpusText);
    const left = await stdioAnswers(SAME.map(([, c]) => c));
    for (let i = 0; i < SAME.length; i++) {
        const right = await worker(SAME[i][1].method, SAME[i][1].params);
        if (JSON.stringify(left[i]?.result ?? left[i]?.error) !== JSON.stringify(right?.result ?? right?.error)) {
            fail(`the two surfaces answer ${SAME[i][0]} differently.`, "Same call, same pinned corpus: a different answer is a dispatch bug in one of them.");
        }
    }
}

// ── read_documents, absolutes ──
{
    const call = await workerOver(corpusText);
    const END = /\[END OF DOCUMENT — ([^\s·.]+)[^\]]*\]$/;
    // ⛔ Parsed from CONTENT, the way a Claude client's model receives it (2.4.2): the document tools
    // carry no structuredContent, because a Claude client shows its model only that part when present.
    const PAGE = /^\[PAGE — documents (\d+)–(\d+) of (\d+)\..*\]$/;
    const readAll = async (args) => {
        const slugs = [];
        let cursor;
        for (let pages = 0; pages < 500; pages++) {
            const r = (await call("tools/call", { name: "read_documents", arguments: { ...args, ...(cursor ? { cursor } : {}) } })).result;
            if (r.structuredContent) fail("read_documents carries structuredContent — a Claude client would show its model that and not the documents");
            const blocks = r.content.slice(0, -1);
            const pageText = r.content.at(-1)?.text ?? "";
            const page = pageText.match(PAGE);
            if (!page) { fail(`read_documents' last block is not a [PAGE …] line: ${pageText.slice(0, 120)}`); return slugs; }
            if (blocks.length !== Number(page[2]) - Number(page[1]) + 1) fail("read_documents returned a block count that does not match its [PAGE] line");
            const bytes = blocks.reduce((n, b) => n + Buffer.byteLength(b.text, "utf8"), 0);
            const max = args.max_bytes ?? 90000;
            if (bytes > max && !(blocks.length === 1 && /larger than max_bytes/.test(pageText))) fail(`a read_documents page is ${bytes} bytes against max_bytes ${max}`);
            for (const b of blocks) {
                const m = b.text.match(END);
                if (!b.text.startsWith("[PROVENANCE") || !m) fail("a read_documents block does not run from its provenance header to its [END OF DOCUMENT] line");
                else slugs.push(m[1]);
            }
            const next = pageText.match(/cursor "([^"]+)"/);
            if (!next) return slugs;
            cursor = next[1];
        }
        fail("read_documents never stopped paging");
        return slugs;
    };
    const listed = async (args) => (await call("tools/call", { name: "list_documents", arguments: args })).result.structuredContent;

    for (const args of [{}, { category: "institutional" }, { voice: "founder", max_bytes: 1000 }]) {
        const want = (await listed(args)).documents.map((d) => d.slug);
        const got = await readAll(args);
        if (JSON.stringify(got) !== JSON.stringify(want)) {
            fail(`paging read_documents(${JSON.stringify(args)}) did not return exactly what list_documents lists`,
                 `${got.length} read vs ${want.length} listed, ${new Set(got).size} distinct — a document lost or repeated at a page boundary.`);
        }
    }
    const all = await listed({});
    if (all.count !== corpusJson.manifest.served || all.completeness?.served !== all.count) {
        fail(`list_documents counts ${all.count} and its completeness block ${all.completeness?.served}; the manifest serves ${corpusJson.manifest.served}`);
    }
    const stale = btoa("0.0.0-another-corpus:3");
    if (!(await call("tools/call", { name: "read_documents", arguments: { cursor: stale } })).result?.isError) {
        fail("a cursor from another corpus version was accepted", "Page 2 of a different corpus must be refused, not served.");
    }
    const gdr = (await call("tools/call", { name: "get_document", arguments: { slug: letter } })).result;
    if (gdr.structuredContent) fail("get_document carries structuredContent — a Claude client would show its model that and not the document (§the-text-never-arrived)");
    const gd = gdr.content[0].text;
    const rr = (await call("resources/read", { uri: `corpus://${letter}` })).result.contents[0].text;
    if (gd !== rr || !END.test(gd)) fail("get_document and resources/read do not return the same text ending at its [END OF DOCUMENT] line");
}

// ── the reader: absolutes ──
{
    const call = await workerOver(corpusText), named = Object.fromEntries((R[2]?.tools ?? []).map((t) => [t.name, t]));
    const shows = Object.values(named).filter((t) => t._meta?.ui).map((t) => t.name).sort().join();
    if (shows !== "reader,show_paper,show_papers") fail(`tools with a screen: ${shows}`, "Only the two the person asks for, and the screen's own. An assistant opens ten papers before it answers.");
    if (named.reader?._meta?.ui?.visibility?.join() !== "app") fail("the screen's own tool is offered to the assistant");
    for (const t of ["show_paper", "show_papers", "reader"]) if (named[t]?._meta?.ui?.resourceUri !== READER_URI) fail(`${t} points at another screen than the one served`);
    const page = (await call("resources/read", { uri: READER_URI })).result?.contents?.[0], old = (await call("resources/read", { uri: "ui://corpus/reader-000000000000.html" })).result?.contents?.[0];
    if (page?.mimeType !== "text/html;profile=mcp-app" || !page.text.startsWith("<!doctype html>") || old?.text !== page.text) fail("the screen's page is not served, or an older address no longer gets today's");
    if (/\bsrc="https?:|<link\b|@import|\burl\(|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(page.text)) fail("the screen's page reaches for something outside itself");
    for (let cursor; ;) { const r = (await call("resources/list", cursor ? { cursor } : {})).result; if (r.resources.some((x) => x.uri.startsWith("ui:"))) fail("the screen's page is listed among the papers"); if (r.resources.some((x) => x.annotations?.lastModified !== undefined)) fail("a paper carries lastModified: a bare day there makes the newest clients refuse the whole list"); if (!(cursor = r.nextCursor)) break; }
    let long = 0;
    for (const d of [...corpusJson.documents, ...corpusJson.held]) {
        const parts = []; let n = 1;
        for (let i = 0; i < n; i++) { const r = (await call("tools/call", { name: "reader", arguments: { slug: d.slug, part: i } })).result, v = JSON.parse(r.content[0].text); if (r.structuredContent) fail("reader carries structuredContent"); if (!i) n = v.parts; parts.push(v.text); long = Math.max(long, r.content[0].text.length); }
        if (parts.join("") !== d.text) fail(`reader's parts of ${d.slug} are not its text`);
        const s = (await call("tools/call", { name: "show_paper", arguments: { slug: d.slug } })).result;
        if (s.isError || s.structuredContent || !s.content[0].text.includes(d.provenance.sha256) || !s.content[0].text.includes(`https://corpus.333.eco/read/${d.slug}`) || s.content[0].text.length > 1500) fail(`show_paper's answer for ${d.slug} is missing its fingerprint or link, or is too long`);
    }
    // ⛔ A paper that isn't archived yet is shown to the person, marked, and handed over by nothing else.
    const say = async (name, args) => (await call("tools/call", { name, arguments: args })).result, pages = [(await say("list_documents", {})).structuredContent.documents];
    for (let cursor; ;) { const r = (await call("resources/list", cursor ? { cursor } : {})).result; pages.push(r.resources.map((x) => x.uri.replace("corpus://", ""))); if (!(cursor = r.nextCursor)) break; }
    const all = JSON.stringify(pages);
    if (!all.includes(`"${corpusJson.documents.at(-1).slug}"`)) fail("the listings were not read to their end");
    if (corpusJson.held.map((d) => d.slug).sort().join() !== corpusJson.manifest.held_documents.map((d) => d.slug).sort().join()) fail("the held papers that can be shown are not the ones the manifest names");
    for (const d of corpusJson.held) {
        const t = (await say("show_paper", { slug: d.slug })).content[0].text, list = (await say("show_papers", { shelf: { "defensive-publications": "research", about: "essays" }[d.genre] ?? d.genre })).content[0].text;
        if (!/^Not yet archived\.$/m.test(t) || /call get_document|explorer\.333\.eco|Archive copy/.test(t) || !t.includes(d.provenance.source_url.split("/").at(-1))) fail(`show_paper doesn't say ${d.slug} isn't archived yet, or offers what it hasn't got`);
        if (list.includes(`/read/${d.slug}`) && !new RegExp(`Not yet archived\\n\\S+/read/${d.slug}$`, "m").test(list)) fail(`show_papers lists ${d.slug} unmarked`);
        if (!JSON.parse((await say("reader", { slug: d.slug })).content[0].text).note) fail(`the screen's copy of ${d.slug} doesn't say it is for the person only`);
        if (!(await say("get_document", { slug: d.slug })).isError || all.includes(`"${d.slug}"`) || JSON.stringify((await say("search_corpus", { query: d.title, limit: 200 })).structuredContent.results.map((r) => r.slug)).includes(`"${d.slug}"`)) fail(`${d.slug} isn't archived, and an assistant is given it`);
    }
    if (long > 100000) fail(`a part of a paper is ${long} characters`, "Apps cut a long answer.");
}

// ── search: the fold, and the line that points at reading (2.4.1) ──
{
    const call = await workerOver(corpusText);
    const search = async (query, limit) => (await call("tools/call", { name: "search_corpus", arguments: { query, ...(limit ? { limit } : {}) } })).result;
    // ⭐ Diacritics optional — the case whose answer is known: `metta` and `mettā` must find
    // the same documents, and `Tonle Sap` must reach the text that writes `Tonlé Sap`.
    const [plain, marked] = [await search("metta", 200), await search("mettā", 200)];
    const ids = (r) => r.structuredContent.results.map((x) => x.slug).sort().join(",");
    if (!marked.structuredContent.matches || ids(plain) !== ids(marked)) {
        fail(`search_corpus does not fold diacritics: "metta" matched ${plain.structuredContent.matches}, "mettā" ${marked.structuredContent.matches}`);
    }
    const tonle = await search("Tonle Sap");
    if (!tonle.structuredContent.matches || !tonle.structuredContent.results.some((r) => r.excerpt.includes("Tonlé"))) {
        fail('search_corpus("Tonle Sap") did not return the verbatim "Tonlé" excerpt', "Fold to match, serve verbatim: the excerpt must carry the corpus's own spelling.");
    }
    // ⛔ The fold must stay Latin-only: Khmer vowel signs are marks too, and stripping them
    // would make Khmer text match what it does not say.
    const { fold } = await import(pathToFileURL(join(BASE, "src", "search.mjs")).href);
    if (fold("ស្រី") !== "ស្រី" || fold("ākāśa") !== "akasa") fail("fold() strips the wrong marks — it must fold Latin diacritics and leave Khmer untouched");

    const broad = await search("Miss Aquarius", 3);
    const line = broad.content[0].text.split("\n").at(-1);
    if (broad.structuredContent.reading !== line) {
        fail("search_corpus's reading line is not in structuredContent too", "A Claude client shows its model only structuredContent, so a line in content alone reaches no Claude reader.");
    }
    const m = line.match(/^\[Showing (\d+) of (\d+) matching documents?, as excerpts\. To answer from the full texts, call read_documents with slugs (\[.*?\])/);
    if (!m || Number(m[1]) !== broad.structuredContent.returned || Number(m[2]) !== broad.structuredContent.matches ||
        m[3] !== JSON.stringify(broad.structuredContent.results.map((r) => r.slug))) {
        fail("search_corpus's text does not end with a [Showing …] line naming exactly the slugs it returned", `got: ${line.slice(0, 200)}`);
    }

    const letters = (await call("tools/call", { name: "list_documents", arguments: { category: "letters" } })).result.structuredContent;
    if (letters.read_with?.tool !== "read_documents" || JSON.stringify(letters.read_with.arguments) !== JSON.stringify({ category: "letters" })) {
        fail("list_documents does not point at read_documents with the filters it was given", JSON.stringify(letters.read_with));
    }
}

// ── a test must not phone home ──
// ⛔ The worker's beacon is a real POST to thonly.org, and every handshake pushes a notification. Running
// this check in process once sent one per run (37 `check-parity` handshakes in a month). With no ANALYTICS
// binding — as here, and as in every test — the worker must send nothing at all.
{
    const realFetch = globalThis.fetch;
    let outbound = 0;
    globalThis.fetch = (...a) => { outbound++; return realFetch(...a); };
    try {
        const call = await workerOver(corpusText);
        await call("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "check-parity", version: "1" } });
        await new Promise((r) => setTimeout(r, 50));
    } finally {
        globalThis.fetch = realFetch;
    }
    if (outbound) fail(`the in-process worker made ${outbound} outbound request(s) during a handshake`, "A test run must not send a live beacon — it pushes a notification to the founder's phone.");
}

// ── check_passage: the known answers (A87 item 2) ──
// ⛔ Every case has an answer fixed in advance, taken from a real document: served verbatim, served with
// the diacritic stripped, one word changed (and the diff must NAME it), and text that is nowhere.
{
    const call = await workerOver(corpusText);
    const check = async (passage, extra = {}) => (await call("tools/call", { name: "check_passage", arguments: { passage, ...extra } })).result;
    const base = "The river I have chosen for this is the Tonlé Sap, renowned as the river that reverses its course twice a year";
    const cases = [
        ["verbatim", base, (r) => r.verdict === "verbatim" && r.found?.[0]?.slug === "the-water-cycle"],
        ["diacritic stripped", base.replace("Tonlé", "tonle"), (r) => r.verdict === "same-words" && r.found?.[0]?.slug === "the-water-cycle"],
        ["one word changed", base.replace("reverses", "doubles"),
            (r) => r.verdict === "differs" && r.nearest?.slug === "the-water-cycle" && r.nearest.differences.some((x) => x.served === "reverses" && x.passage === "doubles")],
        ["nowhere", "Purple elephants negotiate quarterly tariffs with seven bicycles", (r) => r.verdict === "not-found"]
    ];
    for (const [label, passage, ok] of cases) {
        const r = await check(passage);
        if (!r.structuredContent) fail(`check_passage (${label}) carries no structuredContent — a Claude client would show its model nothing`);
        else if (!ok(r.structuredContent)) fail(`check_passage gave the wrong answer for a known case: ${label}`, JSON.stringify(r.structuredContent).slice(0, 300));
    }
}

// ── the manifest refusal ──
// ⛔ Tested against the case whose answer is known: a corpus with one document removed
// and its manifest intact must not be served.
{
    const tampered = JSON.parse(corpusText);
    tampered.documents = tampered.documents.slice(1);
    const call = await workerOver(JSON.stringify(tampered));
    const r = await call("tools/call", { name: "list_documents", arguments: {} });
    if (!r.error || !/does not match its manifest/.test(r.error.message)) {
        fail("a corpus missing one of its manifest's documents was served", "The load-time manifest check did not fire.");
    }
}

if (!ok) process.exit(1);

const tools = (L[2]?.tools ?? []).map((t) => t.name).sort();
console.log(`check-parity: both surfaces answered identically — ${tools.length} tools (${tools.join(", ")});`);
console.log(`              capabilities ${Object.keys(L[1].capabilities).sort().join(", ")}; ` +
            `${(L[3]?.prompts ?? []).length} prompts; protocol ${L[1].protocolVersion}`);
