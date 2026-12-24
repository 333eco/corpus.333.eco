#!/usr/bin/env node
// The link-preview cards, og-en.png and og-km.png (1200x630), drawn from the page's own words, art, fonts and style.
//   node scripts/build-og.mjs            then stamp them (MA /media: drawn by our own code) and commit
// Kept in git and drawn by hand, not on every build: a chat app keeps the first card it sees for an address.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WORDS } from "../site/words.mjs";
import { CRYSTAL, LOGO, MOTES } from "../site/art.mjs";
const BASE = resolve(dirname(fileURLToPath(import.meta.url)), ".."), CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const css = readFileSync(join(BASE, "site/library.css"), "utf8").replaceAll("url(/fonts/", `url(file://${join(BASE, "site/fonts")}/`);
const papers = JSON.parse(readFileSync(join(BASE, "public/site/site.json"), "utf8")).papers.slice(0, 40);
const spines = papers.map((p, i) => `<i class="b ${p.s} v${i % 3}" style="--w:${28 + Math.min(24, Math.floor(p.w / 900))}px;--h:${120 + (i * 37) % 48}px"></i>`).join("");
for (const lang of process.argv.slice(2).length ? process.argv.slice(2) : ["en", "km"]) {
    const t = WORDS[lang], dir = mkdtempSync(join(tmpdir(), "og-")), f = join(dir, "card.html");
    writeFileSync(f, `<!doctype html><html class="${lang} dark"><meta charset="utf-8"><style>${css}
body{width:1200px;height:630px;overflow:hidden}.hero{width:1200px;height:630px;border-radius:0}.crystal{right:40px;bottom:120px;width:480px}.motes.wide{display:block}
.name{position:absolute;left:72px;top:56px;display:flex;align-items:center;gap:14px;font:600 32px "IBM Plex Sans"}h1{position:absolute;left:72px;top:128px;width:${lang === "km" ? 560 : 690}px;font-size:${lang === "km" ? 48 : 72}px;line-height:${lang === "km" ? 1.55 : 1.04}}
p{position:absolute;left:72px;top:${lang === "km" ? 306 : 308}px;width:${lang === "km" ? 590 : 640}px;font-size:${lang === "km" ? 24 : 28}px;line-height:${lang === "km" ? 1.75 : 1.4};color:#efe4ff}
.row{position:absolute;left:0;right:0;bottom:36px;margin:0;padding:0 24px;overflow:hidden}.board{position:absolute;left:0;right:0;bottom:0;height:36px;background:linear-gradient(#f0ddff,#c39bea 7px,#6c3aa4 8px,#4a2380)}</style>
<body><section class="hero">${MOTES.wide.replace('class="motes"', 'class="motes wide"')}${CRYSTAL}<div class="name">${LOGO}<span>The Corpus</span></div><h1>${t.h1}</h1><p>${t.card}</p><div class="row">${spines}</div><div class="board"></div></section></body></html>`);
    execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--allow-file-access-from-files", `--user-data-dir=${dir}/p`, "--window-size=1200,630", "--virtual-time-budget=4000", `--screenshot=${join(BASE, "public", `og-${lang}.png`)}`, `file://${f}`], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
    console.log(`og-${lang}.png`);
}
