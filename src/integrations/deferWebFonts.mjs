// Integrasi build Astro: setelah build, jalankan deferWebFontFaces() pada setiap HTML di dist/
// supaya web font baru dimuat setelah tampilan pertama. Penjelasan lengkap di deferWebFontFaces.ts.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deferWebFontFaces } from './deferWebFontFaces';

async function* htmlFiles(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* htmlFiles(path);
		else if (entry.name.endsWith('.html')) yield path;
	}
}

/** @returns {import('astro').AstroIntegration} */
export default function deferWebFonts() {
	return {
		name: 'defer-web-fonts',
		hooks: {
			'astro:build:done': async ({ dir, logger }) => {
				let count = 0;
				for await (const file of htmlFiles(fileURLToPath(dir))) {
					const html = await readFile(file, 'utf8');
					const updated = deferWebFontFaces(html);
					if (updated !== html) {
						await writeFile(file, updated);
						count++;
					}
				}
				logger.info(`web font ditunda sampai first paint di ${count} halaman`);
			},
		},
	};
}
