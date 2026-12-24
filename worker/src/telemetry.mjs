// What the remote surface records, and what it interrupts someone about.
//
// Two channels, and the split is the whole design:
//
//     Analytics Engine  — counts everything, stays here, answers "is this used"
//     /api/track beacon — the few things worth a phone buzzing, and nothing else
//
// ⛔ THE STDIO SERVER GETS NONE OF THIS, and the asymmetry is the point rather
// than an oversight. This worker runs on our own infrastructure and already sees
// every request it answers; writing down what it was asked adds no reach it did
// not already have. `npx @333eco/corpus` runs on a STRANGER'S MACHINE, where the
// same few lines would be an outbound report about someone's private reading.
// A package that phones home is a different artifact from one that does not.
// ⚠️ If telemetry is ever wanted on the local surface, that is a decision about
// what the package IS, and it belongs in the README before it belongs in code.
//
// ⭐ NO PER-CALLER IDENTITY IS COMPUTED ANYWHERE IN THIS FILE. The client label
// is the SOFTWARE's name — "claude-code", "cursor" — taken from the handshake it
// volunteers, never an IP, never a hash of one, never a cookie. Every user of a
// given client is one label. That is not a promise to behave well: there is no
// code path here that derives a per-caller id, so there is nothing to leak, sell,
// subpoena or regret. The question this server wants answered is *which clients
// reach it*, and that question needs no persons in it.
//
// ⭐ THE NETWORK'S NAME IS RECORDED, since 2026-11-21 (founder: "do all A–D"). It
// is the OPERATOR's name as Cloudflare reports it — a cloud, a carrier, a
// university — the same for everyone on that network, and it answers the one
// question a client's own label cannot: who RUNS a client that calls itself
// `go-http-client`. Like the country, it says where a request came from and not
// who sent it. ⛔ Never the address, never the network's number, never the city:
// `networkOf` reads ONE field and there is no second.
// ⚠️ The honest limit, said in the endpoint's own `records`: an organization that
// runs its own network is named by it.

import { shownIn } from "../../src/reader/tools.mjs";

// The corpus's own hostname, which the allowlist in thonly.org's track-http.ts
// already admits (`([a-z0-9-]+\.)*333\.eco`) — verified against the live endpoint
// rather than read off the regex.
//
// ⚠️ IT MUST BE SET EXPLICITLY AND THE BEACON IS DEAD WITHOUT IT. A browser sets
// Origin; a server-side fetch does not, and the gate 403s a request that carries
// none — confirmed live, not assumed. This constant is that header.
const TRACK_ENDPOINT = "https://thonly.org/api/track";
const TRACK_ORIGIN = "https://corpus.333.eco";

// Client names are advertised by the client and therefore arbitrary. Normalise
// hard: this string becomes an Analytics Engine index (96-byte cap) and a
// Firestore document id, and neither should inherit a stranger's punctuation.
const label = (s) =>
    String(s ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "unknown";

// ⚠️ THE HANDSHAKE IS THE ONLY REQUEST THAT NAMES THE CLIENT. This transport is
// stateless — no session id, no connection — so `tools/call` arrives with nothing
// but a User-Agent. That is a real limit, not a bug to fix: the alternative is
// issuing callers an identifier, which is exactly what the note above says this
// file will not do. Calls are attributed to their user-agent and grouped loosely.
export const clientOf = (msg, request) => {
    const info = msg?.method === "initialize" ? msg?.params?.clientInfo : null;
    if (info?.name) return label(info.name);
    const ua = request.headers.get("user-agent") ?? "";
    // Node's default UA is "node" or "undici"; keep the token, drop the version.
    return label(ua.split(/[/\s]/)[0]);
};

// The one place a request's network is read. Printable ASCII only, capped: the
// string is a stranger's, and it lands in an Analytics Engine blob.
export const networkOf = (request) =>
    String(request?.cf?.asOrganization ?? "")
        .replace(/[^\x20-\x7e]/g, "")
        .slice(0, 64);

/* ------------------------------------------------------------ analytics ------
   One data point per JSON-RPC call. Free, local to the datacenter, and written
   inside waitUntil so it is never in front of a response. */

export const record = (env, ctx, fields) => {
    if (!env.ANALYTICS) return; // unbound in `wrangler dev` without --remote
    const {
        client = "unknown",
        method = "",
        tool = "",
        slug = "",
        country = "",
        protocol = "",
        version = "",
        missedQuery = "",
        network = "",
        results = 0,
        errored = 0,
        ms = 0
    } = fields;
    try {
        env.ANALYTICS.writeDataPoint({
            // Sampling key. Client software is low-cardinality by construction,
            // which is what an index wants — and it is the question being asked.
            indexes: [client],
            // ⚠️ APPEND ONLY. A reader addresses these by position (blob1 … blob9),
            // so a field moved or dropped silently changes what every query means.
            blobs: [client, method, tool, slug, country, protocol, version, missedQuery, network],
            doubles: [results, errored, ms]
        });
    } catch {
        // Telemetry may never be the reason a corpus lookup fails.
    }
};

// ⭐⭐ THE ONLY QUERY TEXT THAT IS EVER STORED IS A QUERY THAT FOUND NOTHING, and
// this is a property rather than a policy. The reason to log searches at all is
// to learn what the corpus is missing; a search that SUCCEEDED tells us only what
// a caller was reading, which is their business and not ours. So the successful
// query has no storage path in this file — not a redaction step someone has to
// remember to keep, but an absent branch. Remove the enforcer and nothing breaks,
// because there is no enforcer.
export const missOf = (name, result) => {
    // show_papers answers in text only: the words it says it found nothing for.
    if (name === "show_papers") return /^Nothing found for “(.*)”\./s.exec(result?.content?.[0]?.text ?? "")?.[1].slice(0, 120) ?? "";
    if (name !== "search_corpus") return "";
    const sc = result?.structuredContent;
    return sc && sc.matches === 0 ? String(sc.query ?? "").slice(0, 120) : "";
};

/* -------------------------------------------------------------- the beacon ---
   ⛔ NOT ONE POST PER TOOL CALL. An agent working through the corpus fires dozens
   of calls in seconds, and a notification channel that reports each of them is a
   channel nobody can read. Two events about the MCP server leave this worker, and one when a page of the library opens (`count`):

     corpus_connect — an MCP handshake. thonly.org's onEventCreated pushes one
                      per handshake by default (founder-ruled 2026-09-09); its
                      BATCH_CORPUS flag restores first-sighting-only, which is
                      what this comment used to describe as the only behaviour.
     corpus_error   — the corpus asset failed to load. Rare by construction, and
                      the one thing here worth an interrupt every time.

   Counting lives in Analytics Engine, above. This channel is for surprises. */

const post = async (env, body, as) => {
    try {
        const res = await fetch(TRACK_ENDPOINT, {
            method: "POST",
            headers: { "content-type": "application/json", origin: TRACK_ORIGIN, ...(as ? { "user-agent": as } : {}) },
            body: JSON.stringify(body)
        });
        return res.status;
    } catch {
        return 0;
    }
};

// ⚠️ A DEAD BEACON MUST NOT LOOK LIKE A QUIET ONE. If the allowlist changes, or
// the Workers runtime refuses to send the Origin header this depends on, the
// POST 403s and every push simply stops — which is indistinguishable from "no new
// clients this week", the exact reading that would let it stay broken for months.
// So the delivery status is written to Analytics Engine as its own row: silence
// on the phone is then something you can go and check rather than infer.
export const beacon = (env, ctx, { event, client, country, data }) => {
    // ⛔ NO BINDING, NO BEACON (2.5.0). The beacon is a real POST to thonly.org, and check-parity runs this worker
    // IN PROCESS — so every `npm run check` sent a live corpus_connect, which pushes a notification per handshake
    // (37 `check-parity` handshakes in one month's /estate §5). Production always has the ANALYTICS binding;
    // a test, and `wrangler dev` without --remote, never does. A dead beacon still cannot look quiet in production,
    // because production is exactly where the binding exists.
    if (!env.ANALYTICS) return;
    ctx.waitUntil(
        post(env, {
            event,
            deviceId: client,
            location: country || "unknown",
            data: { client, ...data }
        }).then((status) => {
            record(env, ctx, {
                client,
                method: "beacon",
                tool: event,
                slug: String(status),
                country,
                errored: status === 204 ? 0 : 1
            });
        })
    );
};

// A page of the library was opened (opened.mjs). ⛔ These fields and no others: legal/privacy.md names them. No `deviceId`, so the counter
// files it as "anon": a label of our own would make every reader look like one device, and the founder's the moment they open a page.
// A count that arrives leaves no row here; one that doesn't is noted, without the page.
const LIBRARY = "corpus.333.eco pages";
export const count = (env, ctx, { page, lang, zone, admin }) => {
    if (!env.ANALYTICS) return; // no binding, nothing sent: see `beacon`
    ctx.waitUntil(
        post(env, { event: "page_view", location: zone, data: { path: page, lang }, ...(admin ? { admin: true } : {}) }, LIBRARY).then((status) => {
            if (status !== 204) record(env, ctx, { client: "library-page", method: "beacon", tool: "page_view", slug: String(status), errored: 1 });
        })
    );
};

// How many things a call returned, from whichever field the tool uses to say so.
// Zero is a real answer here — a search that matched nothing and a listing that
// filtered to nothing are the rows worth looking at.
export const resultsOf = (result) => {
    const sc = result?.structuredContent;
    // get_document and read_documents return text only (2.4.2): count the documents delivered.
    if (!sc) return Array.isArray(result?.content) ? result.content.filter((c) => /\[END OF DOCUMENT — /.test(c?.text ?? "")).length || shownIn(result) : 0;
    if (typeof sc.matches === "number") return sc.matches;
    if (typeof sc.count === "number") return sc.count;
    // read_documents: the documents on THIS page, not the whole matched set.
    if (typeof sc.returned === "number") return sc.returned;
    if (Array.isArray(sc.resources)) return sc.resources.length;
    return 0;
};
