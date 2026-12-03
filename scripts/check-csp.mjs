// Dijalankan setelah build (npm run check:csp). CSP situs ini melarang skrip inline dan atribut
// event, jadi HTML hasil build tidak boleh memuatnya; kalau ada, skrip itu diam-diam tidak
// berjalan di browser. Skrip ini menggagalkan CI sebelum hal itu sampai ke produksi.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';

function* htmlFiles(dir) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) yield* htmlFiles(path);
		else if (name.endsWith('.html')) yield path;
	}
}

const problems = [];
let count = 0;
for (const file of htmlFiles(DIST)) {
	count++;
	const html = readFileSync(file, 'utf8');
	const name = relative(DIST, file);

	for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
		// <script type="application/ld+json"> dan sejenisnya adalah data, bukan kode.
		const type = tag.match(/\btype="([^"]*)"/i)?.[1] ?? '';
		const isCode = type === '' || type === 'module' || type === 'text/javascript';
		if (isCode && !/\bsrc=/.test(tag)) problems.push(`${name}: skrip inline ${tag}`);
	}
	for (const attr of html.match(/\son[a-z]+="[^"]*"/gi) ?? []) {
		problems.push(`${name}: atribut event${attr}`);
	}
}

if (count === 0) {
	console.error(`Tidak ada HTML di ${DIST}/. Jalankan "npm run build" dulu.`);
	process.exit(1);
}
if (problems.length) {
	console.error(`CSP: ${problems.length} skrip inline/atribut event ditemukan:\n` + problems.slice(0, 20).join('\n'));
	process.exit(1);
}
console.log(`CSP: ${count} halaman, tanpa skrip inline maupun atribut event.`);
