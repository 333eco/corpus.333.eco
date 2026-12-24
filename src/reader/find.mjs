// Where quoted words stand in a paper, as a reader sees it. One function, so the assistant's answer, the web page and the screen in a
// chat can't disagree. Case, accents, curly quotes, dashes and line breaks don't count as a difference; a changed word does.
const ONE = { "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", "‑": "-", "−": "-", "…": "." };
const plain = (c) => { const f = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); return ONE[f] ?? f; };
function flat(s) {
    let text = ""; const at = [];
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (/\s/.test(c)) { if (text && !text.endsWith(" ")) { text += " "; at.push(i); } continue; }
        if (/[*_`\u200b\u00ad]/.test(c)) continue; // a quote copied from the source still carries its markup
        for (const x of plain(c)) { text += x; at.push(i); }
    }
    return { text, at };
}
export const LONGEST = 2000;
/** Every place, as [start, end) in `text`. Words alone: a quote cut in the middle of a word is still found. */
export function locate(text, words) {
    const w = flat(String(words ?? "").slice(0, LONGEST).trim().replace(/^["“”‘]+|["“”’]+$/g, "")).text.trim(), out = [];
    if (!/[\p{L}\p{N}]/u.test(w)) return out;
    const { text: hay, at } = flat(text);
    for (let i = hay.indexOf(w); i !== -1; i = hay.indexOf(w, i + w.length)) out.push([at[i], at[i + w.length - 1] + 1]);
    return out;
}
