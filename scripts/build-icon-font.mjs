// Membuat ulang src/assets/fonts/material-symbols.woff2 dari daftar ikon di material-symbols.json.
// Font Material Symbols lengkap berukuran sekitar 1,1 MB; subset berisi ikon yang dipakai saja
// hanya belasan KB. Jalankan setelah menambah ikon baru: npm run icons
// (tests/icons.test.ts gagal bila ada ikon di kode yang belum masuk daftar).
import { readFileSync, writeFileSync } from 'node:fs';

const MANIFEST = 'src/assets/fonts/material-symbols.json';
const OUTPUT = 'src/assets/fonts/material-symbols.woff2';
// User-Agent browser modern supaya Google Fonts menjawab dengan woff2.
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const { axes, icons } = JSON.parse(readFileSync(MANIFEST, 'utf8'));
// Google Fonts mewajibkan icon_names urut alfabet.
const names = [...new Set(icons)].sort();

const cssUrl = `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:${axes}&icon_names=${names.join(',')}&display=block`;
const css = await fetch(cssUrl, { headers: { 'User-Agent': USER_AGENT } }).then((res) => {
	if (!res.ok) throw new Error(`Google Fonts menjawab ${res.status}`);
	return res.text();
});

const fontUrl = css.match(/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)\s*format\('woff2'\)/)?.[1];
if (!fontUrl) throw new Error('URL woff2 tidak ditemukan di CSS Google Fonts.');

const font = Buffer.from(await fetch(fontUrl).then((res) => res.arrayBuffer()));
if (font.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error('Berkas yang diunduh bukan woff2.');

writeFileSync(OUTPUT, font);
writeFileSync(MANIFEST, `${JSON.stringify({ axes, icons: names }, null, '\t')}\n`);
console.log(`${OUTPUT}: ${names.length} ikon, ${(font.length / 1024).toFixed(1)} KB`);
