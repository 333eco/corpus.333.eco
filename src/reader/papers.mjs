// What the reader shows about a paper besides its words, taken from the index. An unknown kind, date, status or page stops the build:
// a paper drawn with a gap where a fact should be would look finished.
import { fold, match, terms } from "../search.mjs";
import { SHARED } from "./words.mjs";
import { esc } from "./render.mjs";

export const SHELVES = ["research", "essays", "positions", "white-papers", "letters", "program"];
const SHELF_OF = { "defensive-publications": "research", essays: "essays", about: "essays", positions: "positions", "white-papers": "white-papers", letters: "letters", program: "program" };
export const shelfOf = (genre, who) => { if (!Object.hasOwn(SHELF_OF, genre)) throw new Error(`${who}: a kind with no shelf ("${genre}")`); return SHELF_OF[genre]; };
export const isoDate = (raw, who) => {
    const s = String(raw ?? "").trim(), a = /^\d{4}-\d{2}-\d{2}/.exec(s), b = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(s), m = b ? SHARED.en.mo.indexOf(b[2]) + 1 : 0;
    if (a) return a[0];
    if (!m) throw new Error(`${who}: a date this build can't read: "${s}"`);
    return `${b[3]}-${String(m).padStart(2, "0")}-${b[1].padStart(2, "0")}`;
};
export const ownPage = (u, who) => { const x = /^https?:\/\//.test(u ?? "") ? u : `https://${u ?? ""}`; if (!/^https:\/\/(thonly\.org|heartbank\.net|missaquarius\.org)\//.test(x)) throw new Error(`${who}: no page of its own ("${u}")`); return x; };
const STATUS = { draft: "draft", "scaffold-awaiting-author-revision": "raw", living: "living" };

/** A paper on a shelf or in a list. The names are short because the site keeps the whole list in one small file. */
export const cardOf = (d) => ({ g: d.slug, t: d.title, ...(d.subtitle ? { n: d.subtitle } : {}), d: isoDate(d.date, d.slug), s: shelfOf(d.genre, d.slug), w: d.words ?? 0, u: ownPage(d.provenance.canonical_url, d.slug) });
/** The same paper, opened. A paper that is revised on purpose is cited by the number that always leads to its newest version. */
export const factsOf = (d) => {
    const p = d.provenance; if (!Object.hasOwn(STATUS, d.status)) throw new Error(`${d.slug}: a status with no words ("${d.status}")`);
    return { ...cardOf(d), by: d.authors, st: STATUS[d.status], sha: p.sha256, ...(p.doi ? { doi: p.doi } : {}), ...(d.status === "living" && p.concept_doi ? { cite: p.concept_doi } : {}), ...(p.opentimestamps ? { day: 1 } : {}), ...(d.licence.attribution_required ? { name: 1 } : {}), lic: d.licence.id };
};
/** A paper that isn't archived yet: marked, and checked against its public file, since B-Explorer knows only the papers in the index. */
export const heldCard = (d) => ({ ...cardOf(d), h: 1 });
export const heldFacts = (d) => ({ ...factsOf(d), h: 1, src: d.provenance.source_url.replace(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\//, "https://github.com/$1/blob/$2/") });
export const newestFirst = (papers) => papers.sort((a, b) => (a.d === b.d ? (a.g < b.g ? -1 : 1) : a.d < b.d ? 1 : -1));

/** A passage as plain words: the paper's own text without its markup, cut where the index cut it. */
const plain = (s) => s.replace(/<[^>\n]*>/g, "").replace(/!?\[([^\]\n]*)\]\([^)\s]*\)?/g, "$1").replace(/\]\([^)\s]*\)?/g, "").replace(/^\s*(?:[>#|+-]+\s*)+/gm, "").replace(/\s*\|\s*/g, " ").replace(/[*`\[\]]|\\(?=[*_|])/g, "").replace(/[-─═]{4,}/g, " ").replace(/\s+/g, " ").trim();

/** The found words, marked. Compared the way the search compares them, so `metta` marks *mettā*; cut from the original. */
const mark = (s, needles) => {
    const hay = fold(s.toLowerCase());
    if (hay.length !== s.length) return esc(s);
    const hits = [];
    for (const n of needles) for (let i = hay.indexOf(n); n && i !== -1; i = hay.indexOf(n, i + n.length)) hits.push([i, i + n.length + (/^[\p{L}\p{M}\p{N}]*/u.exec(s.slice(i + n.length))?.[0].length ?? 0)]);
    let out = "", at = 0;
    for (const [a, b] of hits.sort((x, y) => x[0] - y[0])) { if (a < at) continue; out += `${esc(s.slice(at, a))}<mark>${esc(s.slice(a, b))}</mark>`; at = b; }
    return out + esc(s.slice(at));
};

/** What a search finds: titles of every paper given, and the text of every paper the index serves. In the order given, all of them. */
export function findPapers(papers, bySlug, words) {
    const found = [];
    for (const p of papers) {
        const doc = p.h ? null : bySlug.get(p.g), m = doc ? match(doc.text, words, 260) : null;
        if (!m && !match(p.n ? `${p.t} ${p.n}` : p.t, words)) continue;
        const whole = fold(words.toLowerCase()).trim();
        found.push(m ? { ...p, x: mark(plain(m.excerpt), m.mode === "phrase" ? [whole] : terms(words)) } : p);
    }
    return found;
}
