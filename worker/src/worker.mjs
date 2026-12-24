// The remote MCP server for the corpus — Cloudflare Workers.
//
// Same tools, same provenance envelope, same refusal to summarise as the local
// stdio server one directory up. What differs is the transport and where the
// corpus lives.
//
// ⭐ IT CONSUMES THE PUBLISHED PACKAGE, NOT THE CORPORA. scripts/sync.mjs copies
// dist/corpus.json out of an installed @333eco/corpus at an EXACT pinned version.
// That is the whole reason a second surface is safe to have: local and remote
// cannot disagree about what a document says, because they are the same bytes
// from the same tarball. A worker that re-read the source repositories would be
// a second opinion, and two opinions about a canonical text is one too many.
//
// ⚠️ THE CORPUS IS A STATIC ASSET, NOT A BUNDLED IMPORT. Gzipped it is 1.61 MB
// and a Worker script is capped at 1 MB compressed on the free plan, so importing
// it would fail to deploy — and would keep failing more as the corpus grows.
// Static Assets are served outside that budget. The worker fetches the corpus
// once per isolate and memoises it; subsequent requests in that isolate pay
// nothing. A cold isolate pays one same-datacenter fetch.
//
// ⚠️ TRANSPORT IS STREAMABLE HTTP, NOT THE OLD HTTP+SSE PAIR. A single endpoint
// takes POSTed JSON-RPC and answers with JSON. This server is stateless and
// read-only — no sessions, no server-initiated messages — so it never needs to
// upgrade a response to an SSE stream, and GET returns 405 rather than opening
// one that would carry nothing. Check the current MCP spec revision before
// adding either; the transport is the part of this file most likely to age.

import { RESOURCE_TEMPLATES, listResources, readResource, completeArgument } from "../../src/resources.mjs";
import { structured } from "../../src/results.mjs";
import { envelope } from "../../src/envelope.mjs";
import { PROMPTS, getPrompt } from "../../src/prompts.mjs";
import { BASE_TOOLS, withFacets } from "../../src/base-tools.mjs";
import { READ_TOOLS, READ_INSTRUCTIONS, filterDocuments, readDocuments, getDocument, readWith, completenessOf, manifestProblems } from "../../src/read-tools.mjs";
import { PROGRAM_TOOLS, PROGRAM_TOOL_NAMES, PROGRAM_INSTRUCTIONS, callProgramTool } from "../../src/program-tools.mjs";
import { networkOf, clientOf, record, missOf, resultsOf, beacon } from "./telemetry.mjs";
import { searchCorpus } from "../../src/search.mjs";
import { CONFORMANCE_TOOLS, checkPassage } from "../../src/conformance.mjs";
import { READER_CAPABILITY, READER_TOOLS, READER_TOOL_NAMES, callReaderTool, readerPage } from "../../src/reader/tools.mjs";
import { SEARCHES, sitePage, siteSearch, wantsJson } from "./site.mjs";
import { opened } from "./opened.mjs";

// ⭐ THE PROGRAM TOOLS, THE READ TOOLS AND THE ENVELOPE ARE IMPORTED, NOT COPIED. A
// hand-kept second copy is exactly how this endpoint would end up advertising — or
// answering — differently from the npm package; the envelope was once kept as a copy
// "to be diffed by eye", drifted, and was caught only by a check that compared answers
// (see src/envelope.mjs). Wrangler bundles JavaScript, so a shared module costs
// nothing here; only the corpus itself has to stay a static asset.

const JSON_HEADERS = {
    "content-type": "application/json",
    // A public read-only endpoint. Browsers reach it from arbitrary origins and
    // there is nothing to protect: every byte served is already published under
    // an open licence at a canonical URL.
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, mcp-protocol-version",
    "access-control-allow-methods": "POST, OPTIONS"
};

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

// Memoised per isolate. Cloudflare reuses an isolate across requests, so the
// 4.8 MB parse happens on cold start and not per request.
let corpusPromise = null;

const loadCorpus = (env) => {
    if (!corpusPromise) {
        corpusPromise = env.ASSETS.fetch(new Request("https://assets.local/corpus.json"))
            .then((r) => {
                if (!r.ok) throw new Error(`corpus.json asset returned ${r.status}`);
                return r.json();
            })
            // ⛔ A corpus that does not match its own manifest is not served — the
            // same refusal as the stdio server. Thrown here, it takes the corpus_error
            // path: an incomplete corpus is an outage, not a quiet degradation.
            .then((c) => {
                const problems = manifestProblems(c);
                if (problems.length) throw new Error(`corpus.json does not match its manifest: ${problems.join("; ")}`);
                return c;
            })
            .then((c) => ({ ...c, bySlug: new Map(c.documents.map((d) => [d.slug, d])) }))
            // A failed load must not be memoised, or one bad cold start poisons
            // the isolate for as long as it lives.
            .catch((e) => {
                corpusPromise = null;
                throw e;
            });
    }
    return corpusPromise;
};


const TOOLS = [...BASE_TOOLS, ...READ_TOOLS, ...CONFORMANCE_TOOLS, ...READER_TOOLS];

const KNOWN_TOOLS = new Set([...TOOLS, ...PROGRAM_TOOLS].map((t) => t.name));

const asText = (v) => ({ content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });


const callTool = (corpus, name, args) => {
    if (name === "search_corpus") {
        // Shared with the other surface (search.mjs): the answer, the excerpts and the
        // reading line cannot differ between them.
        return searchCorpus({ documents: corpus.documents, envelope }, args);
    }

    if (name === "get_document") {
        // Shared (read-tools.mjs), and TEXT ONLY since 2.4.2 — see §the-text-never-arrived there.
        return getDocument({ bySlug: corpus.bySlug }, args);
    }
    if (name === "check_passage") {
        // Shared (conformance.mjs): judges the passage, never who quotes it.
        return checkPassage({ documents: corpus.documents, bySlug: corpus.bySlug, envelope }, args);
    }
    if (name === "read_documents") {
        return readDocuments({ documents: corpus.documents, bySlug: corpus.bySlug, version: String(corpus.package_version ?? "") }, args);
    }
    if (PROGRAM_TOOL_NAMES.includes(name)) {
        return callProgramTool(
            { program: corpus.program ?? null, bySlug: corpus.bySlug, envelope, asText },
            name,
            args
        );
    }
    if (READER_TOOL_NAMES.includes(name)) {
        // Shared (reader/tools.mjs): a paper or a shelf shown to the PERSON, and the screen that shows it.
        return callReaderTool({ documents: corpus.documents, bySlug: corpus.bySlug, held: corpus.held }, name, args);
    }
    if (name === "list_documents") {
        // ⭐ The SAME filter read_documents applies (read-tools.mjs).
        const documents = filterDocuments(corpus.documents, args)
            .map((d) => ({
                slug: d.slug,
                title: d.title,
                genre: d.genre,
                // ⭐ Carried in the index since the first build and exposed by
                // nothing until now. `institutional` is the four-body shelf,
                // `mechanism` the how-it-works shelf — the corpus already had a
                // topic taxonomy and no way to ask it a question.
                category: d.category,
                // ⭐ WHO IS SPEAKING, derived from genre in the builder rather
                // than stored per file. It is what makes "tell me about the
                // founder" one call instead of three.
                voice: d.voice,
                date: d.date,
                licence: d.licence.id,
                doi: d.provenance.doi,
                opentimestamps: d.provenance.opentimestamps,
                // A140: size before reading. Bytes and words, never tokens.
                bytes: d.bytes,
                words: d.words
            }));
        return structured({
            count: documents.length,
            // For THIS filtered set — what reading it with read_documents would cost.
            total_bytes: documents.reduce((n, d) => n + (d.bytes ?? 0), 0),
            total_words: documents.reduce((n, d) => n + (d.words ?? 0), 0),
            licences: corpus.licences,
            // The shelves, so a caller can narrow without guessing the vocabulary.
            categories: corpus.documents.reduce((a, d) => ((a[d.category ?? "uncategorised"] = (a[d.category ?? "uncategorised"] ?? 0) + 1), a), {}),
            // Always the FULL count, never narrowed by the filter — a set of
            // documents means nothing without the honest denominator beside it,
            // the same reason list_predictions returns by_state unfiltered.
            ...(corpus.voices ? { voices: corpus.voices } : {}),
            // A87: the manifest's counts and reasons beside the listing they account for.
            ...(corpus.manifest ? { completeness: completenessOf(corpus) } : {}),
            // 2.4.1: what to call to read this listing in full — the same filters, as arguments.
            ...(readWith(args, documents.length) ? { read_with: readWith(args, documents.length) } : {}),
            documents: documents
        });
    }
    throw new Error(`unknown tool: ${name}`);
};

const handlers = {
    initialize: (_corpus, params) => ({
        protocolVersion: PROTOCOL_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
        // See the stdio server: subscribe/listChanged are omitted on purpose.
        capabilities: { tools: {}, resources: {}, completions: {}, prompts: {}, extensions: READER_CAPABILITY },
        // ⭐ The version of the CORPUS PACKAGE this worker is pinned to, not of the
        // worker's own code — the honest answer for a surface built around an
        // exact pin, and the same number the stdio server reports for that build.
        serverInfo: { name: "corpus.333.eco (remote)", version: _corpus?.package_version ?? "0.0.0-unbuilt" },
        instructions:
            "An open-licensed corpus served with verifiable provenance. Every document carries a sha256, and most " +
            "carry a DOI and an OpenTimestamps proof anchored in Bitcoin, so you can check any passage you intend to " +
            "cite rather than trusting this server. Documents under CC-BY carry attribute_to in their licence block; " +
            "honour it. Text is returned verbatim and is never summarised, because a summary cannot be hash-verified." +
            READ_INSTRUCTIONS +
            (_corpus?.program ? PROGRAM_INSTRUCTIONS : "")
    }),
    // ⚠️ Takes the corpus, because whether the program tools exist depends on
    // whether the pinned package's index carries a program block.
    // ⭐ Same derivation as the stdio surface, from the same pinned artifact —
    // so the two cannot advertise different facet values.
    "tools/list": (corpus) => ({
        tools: withFacets(corpus?.program ? [...TOOLS, ...PROGRAM_TOOLS] : TOOLS, corpus)
    }),
    "resources/list": (corpus, params) => listResources(corpus.documents, params?.cursor),
    "resources/templates/list": () => ({ resourceTemplates: RESOURCE_TEMPLATES }),
    "resources/read": (corpus, params) => readerPage(params?.uri) ?? readResource(params?.uri, corpus.bySlug),
    "prompts/list": () => ({ prompts: PROMPTS }),
    "prompts/get": (corpus, params) => getPrompt(params?.name, params?.arguments),
    "completion/complete": (corpus, params) => completeArgument(params?.ref, params?.argument, corpus.documents),
    // See the stdio server: an unknown tool is a protocol error, a miss inside a
    // known one is a tool-execution error whose message is guidance the model
    // should get back as readable context rather than as -32603.
    "tools/call": (corpus, params) => {
        const name = params?.name;
        if (!KNOWN_TOOLS.has(name)) throw new Error(`unknown tool: ${name}`);
        try {
            return callTool(corpus, name, params?.arguments);
        } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
        }
    }
};

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        if (request.method === "OPTIONS") return new Response(null, { headers: JSON_HEADERS });

        // HEAD answers as GET does, without the body, and writes no row: a link checker is not a reader. /mcp keeps its 405.
        if (request.method === "HEAD" && url.pathname !== "/mcp") {
            const r = await this.fetch(new Request(request.url, { headers: request.headers }), { ...env, ANALYTICS: undefined }, ctx);
            return new Response(null, { status: r.status, headers: r.headers });
        }

        // ⭐ THE MANIFEST, ON ITS OWN (A87). What the build considered and what became of
        // each file — served where a person or a script can fetch it without speaking
        // MCP, and compared by nobody's goodwill: loadCorpus already refused to serve a
        // corpus that does not match it.
        if (request.method === "GET" && url.pathname === "/manifest.json") {
            const corpus = await loadCorpus(env).catch(() => null);
            record(env, ctx, { client: clientOf(null, request), country: request.cf?.country ?? "", network: networkOf(request), method: "GET /manifest.json", version: String(corpus?.package_version ?? "") });
            if (!corpus?.manifest) {
                return new Response(JSON.stringify({ error: "the served corpus carries no manifest" }), { status: 404, headers: JSON_HEADERS });
            }
            return new Response(JSON.stringify({ package_version: corpus.package_version, ...corpus.manifest }, null, 2), { headers: JSON_HEADERS });
        }

        // What explorer.333.eco lists: each served document's own facts and no text, always this deploy's, so the Explorer needs no rebuild of its own.
        if (request.method === "GET" && url.pathname === "/provenance.json") {
            const corpus = await loadCorpus(env);
            record(env, ctx, { client: clientOf(null, request), country: request.cf?.country ?? "", network: networkOf(request), method: "GET /provenance.json", version: String(corpus?.package_version ?? "") });
            return new Response(JSON.stringify({
                package_version: corpus.package_version,
                documents: corpus.documents.map((d) => ({ slug: d.slug, title: d.title, subtitle: d.subtitle ?? null, genre: d.genre, date: d.date, repo: d.repo, path: d.path, licence: d.licence?.id, sha256: d.provenance.sha256, doi: d.provenance.doi ?? null, archive_matches_today: d.provenance.deposited_matches_current ?? null, opentimestamps: !!d.provenance.opentimestamps, source_url: d.provenance.source_url ?? null, read_at: d.provenance.canonical_url ?? null })),
            }), { headers: JSON_HEADERS });
        }
        // The icon (the B-Emblem in amethyst, scripts/build-icons.py): the MCP Registry and directories show it.
        if (request.method === "GET" && (url.pathname === "/icon-512.png" || url.pathname === "/favicon.svg")) {
            const r = await env.ASSETS.fetch(new Request("https://assets.local" + url.pathname));
            return new Response(r.body, { status: r.status, headers: { "Content-Type": url.pathname.endsWith(".png") ? "image/png" : "image/svg+xml",
                "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" } });
        }
        // The web pages (site.mjs). ⛔ They never load the corpus and never write a row. A page that opens in a browser says so at /opened.
        const about = url.pathname === "/about.json", describes = about || (url.pathname === "/" && wantsJson(request));
        if (request.method === "GET" && url.pathname !== "/mcp" && !describes) return sitePage(request, url, env);
        // The server describing itself. It answered every GET until 2026-12-23. It keeps "/" for whoever asks that address for JSON
        // (thonly.org does) and has /about.json for good, where nothing is written down.
        if (request.method === "GET" && describes) {
            const corpus = await loadCorpus(env).catch(() => null);
            if (!about) record(env, ctx, { client: clientOf(null, request), country: request.cf?.country ?? "", network: networkOf(request), method: "GET", version: String(corpus?.package_version ?? "") });
            return new Response(
                JSON.stringify(
                    {
                        name: "corpus.333.eco",
                        transport: "MCP over Streamable HTTP",
                        endpoint: new URL("/mcp", url).toString(),
                        documents: corpus?.document_count ?? null,
                        licences: corpus?.licences ?? null,
                        ...(corpus?.manifest
                            ? { manifest: new URL("/manifest.json", url).toString(), completeness: { candidates: corpus.manifest.candidates, served: corpus.manifest.served, excluded: corpus.manifest.excluded, held: corpus.manifest.held } }
                            : {}),
                        local_equivalent: "npx @333eco/corpus",
                        source: "https://github.com/333eco/corpus.333.eco",
                        note: "Every response carries the document's sha256, DOI and OpenTimestamps status so you can verify what you were given.",
                        // ⭐ SAID HERE BECAUSE THIS IS WHERE IT CAN BE READ. A
                        // privacy policy is a page someone has to go and find;
                        // this is the endpoint describing itself, in the one
                        // response a caller gets for free before doing anything.
                        // The disclosure travels with the thing it is about.
                        records: {
                            pages: "A visit to the front page, a shelf or a paper in a browser is counted: the page, its language, the browser's time zone and the time, with a mark if it is an administrator's. No id. A search on the site is not counted. https://corpus.333.eco/privacy",
                            what: "Per-call counts: the JSON-RPC method, the tool, the document slug, the client software's own name from its handshake, and two things Cloudflare resolves about where a request came from: the country, and the name of the network (its operator: a cloud, a carrier, a university). Search text is stored ONLY when a search matched nothing, because the reason to keep it is to learn what this corpus lacks.",
                            not: "No IP address, no network number, no city, no cookie, no per-caller id of any kind. Every user of a given client is one label, and everyone on a network shares its name; an organization that runs its own network is named by it. Successful search text is never written down.",
                            local: "npx @333eco/corpus records nothing and sends nothing. It runs on your machine and this does not apply to it — except for its --report-gap and --report-bug commands, which send only when you type them and print the whole payload first.",
                            reports: "POST /report stores the text of a voluntary gap or bug report and the reporter's package version. Not the country or the network, which this endpoint resolves for everything else and deliberately drops here."
                        }
                    },
                    null,
                    2
                ),
                { headers: { ...JSON_HEADERS, vary: "Accept" } }
            );
        }

        // ⭐⭐ `/report` — the receiving end of `--report-gap` and `--report-bug`.
        // The one signal a corpus server cannot get by observing: what someone
        // running the LOCAL package looked for and did not find, or found broken.
        // Supplied by being asked, never by watching.
        //
        // ⭐ IT RECORDS THE TEXT AND NOTHING ELSE — deliberately not the country or
        // the network, which every other row here carries and which Cloudflare
        // hands over for free. A voluntary note has no use for where the sender was standing,
        // and collecting a thing because it is available is how a narrow purpose
        // widens.
        //
        // ⚠️ Public and unauthenticated, so the cap is enforced HERE and not only
        // in the client: a client-side limit constrains our own CLI and nobody
        // else. Analytics Engine caps blobs at 5120 bytes total in any case.
        //
        // ⚠️ `/gap` is kept as an alias because it was deployed and documented
        // before `--report-bug` existed. It costs one line, and a published
        // endpoint that starts 404ing is a worse trade than a spare route.
        if (request.method === "POST" && (url.pathname === "/report" || url.pathname === "/gap")) {
            const body = await request.json().catch(() => null);
            const kind = url.pathname === "/gap" ? "gap" : String(body?.kind ?? "");
            const text = String(body?.text ?? body?.gap ?? "").trim().slice(0, 200);
            if (kind !== "gap" && kind !== "bug") {
                return new Response(JSON.stringify({ error: 'kind must be "gap" or "bug"' }), { status: 400, headers: JSON_HEADERS });
            }
            if (!text) {
                return new Response(JSON.stringify({ error: "text is required" }), { status: 400, headers: JSON_HEADERS });
            }
            record(env, ctx, {
                client: `report-${kind}`,
                method: kind,
                version: String(body?.version ?? "").slice(0, 32),
                missedQuery: text
            });
            return new Response(JSON.stringify({ ok: true, kind, recorded: text }), { headers: JSON_HEADERS });
        }

        if (request.method === "POST" && url.pathname === "/opened") return opened(request, url, env, ctx);

        // The page's search box. ⛔ Recorded nowhere, unlike an assistant's search (site.mjs says why).
        if (request.method === "POST" && SEARCHES.has(url.pathname)) return siteSearch(request, url, env, loadCorpus);

        // No sessions and no server-initiated messages, so there is nothing to
        // stream. Saying so is better than holding open a stream that never
        // carries anything.
        if (request.method === "GET") {
            return new Response(JSON.stringify({ error: "This server is stateless; it sends no server-initiated messages. POST JSON-RPC to /mcp." }), {
                status: 405,
                headers: { ...JSON_HEADERS, allow: "POST, OPTIONS" }
            });
        }

        if (request.method !== "POST") {
            return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: { ...JSON_HEADERS, allow: "POST, OPTIONS" } });
        }

        let msg;
        try {
            msg = await request.json();
        } catch {
            return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }), { headers: JSON_HEADERS });
        }

        // Notifications carry no id and get 202 with no body, per the transport.
        if (msg.id === undefined) return new Response(null, { status: 202, headers: JSON_HEADERS });

        const handler = handlers[msg.method];
        if (!handler) {
            return new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `method not found: ${msg.method}` } }), { headers: JSON_HEADERS });
        }

        // ⛔ WHAT A PERSON DOES ON THE SCREEN IN A CHAT IS WRITTEN DOWN NOWHERE (founder 2026-12-24; legal/privacy.md says it). Decided
        // here, before the corpus is loaded, and by taking the counter away, so no later line can write a row or send a note by mistake.
        if (msg.method === "tools/call" && msg.params?.name === "reader") env = { ...env, ANALYTICS: undefined };

        const started = Date.now();
        const client = clientOf(msg, request);
        const country = request.cf?.country ?? "";
        const network = networkOf(request);
        const rpcError = (m) => new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: m } }), { headers: JSON_HEADERS });

        // ⚠️ THE CORPUS LOAD IS ITS OWN TRY, AND THE SPLIT IS WHAT KEEPS THE
        // BEACON QUIET. A failed asset fetch is an outage worth a push; an
        // unknown tool name is a caller's mistake and worth a counter. Wrapped
        // together — as they were — every stranger probing for a tool that does
        // not exist would ring the same bell as the corpus going dark, and the
        // bell would stop meaning anything.
        let corpus;
        try {
            corpus = await loadCorpus(env);
        } catch (e) {
            record(env, ctx, { client, country, network, method: msg.method, errored: 1, ms: Date.now() - started });
            beacon(env, ctx, { event: "corpus_error", client, country, data: { method: String(msg.method ?? ""), message: String(e.message).slice(0, 200) } });
            return rpcError(e.message);
        }

        try {
            const result = handler(corpus, msg.params);
            const args = msg.params?.arguments;
            record(env, ctx, {
                client,
                country,
                network,
                method: String(msg.method ?? ""),
                tool: msg.method === "tools/call" ? String(msg.params?.name ?? "") : "",
                slug: String(args?.slug ?? msg.params?.uri ?? ""),
                protocol: String(msg.params?.protocolVersion ?? ""),
                version: String(corpus.package_version ?? ""),
                missedQuery: missOf(msg.params?.name, result),
                results: resultsOf(result),
                errored: result?.isError ? 1 : 0,
                ms: Date.now() - started
            });
            // The handshake is the session, so this fires once per connection
            // rather than once per call. What thonly.org DOES with it is its
            // call, not ours: since 2026-09-09 it pushes one per handshake, and
            // its BATCH_CORPUS flag folds them back to first-sighting-only.
            if (msg.method === "initialize") {
                beacon(env, ctx, {
                    event: "corpus_connect",
                    client,
                    country,
                    data: {
                        version: String(msg.params?.clientInfo?.version ?? ""),
                        protocol: String(msg.params?.protocolVersion ?? ""),
                        corpus: String(corpus.package_version ?? "")
                    }
                });
            }
            return new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }), { headers: JSON_HEADERS });
        } catch (e) {
            // Counted, never pushed: a malformed request is the caller's problem.
            record(env, ctx, { client, country, network, method: String(msg.method ?? ""), errored: 1, ms: Date.now() - started });
            return rpcError(e.message);
        }
    }
};
