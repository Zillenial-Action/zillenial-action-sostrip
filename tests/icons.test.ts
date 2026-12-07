import { describe, expect, it } from 'vitest';
import manifest from '../src/assets/fonts/material-symbols.json';
import font from '../src/assets/fonts/material-symbols.woff2?raw';

// Font ikon hanya berisi ikon di material-symbols.json. Ikon yang dipakai di kode tetapi tidak ada
// di daftar akan tampil sebagai teks namanya, jadi test ini menjaga keduanya tetap selaras.

const sources = import.meta.glob<string>('../src/**/*.{astro,ts}', { query: '?raw', import: 'default', eager: true });

const ICON_PATTERNS = [
	// <span class="material-symbols-outlined …">nama</span>, termasuk yang memakai {iconClass}
	/class=(?:"[^"]*material-symbols-outlined[^"]*"|\{iconClass\})[^>]*>\s*([a-z0-9_]+)\s*</g,
	/data-icon="([a-z0-9_]+)"/g,
	// Data ikon di skrip/frontmatter: { icon: 'nama', … }
	/\bicon:\s*'([a-z0-9_]+)'\s*[,}]/g,
	// Pembuat ikon di skrip: icon('nama', …) dan makeIcon('nama')
	/\b(?:icon|makeIcon)\('([a-z0-9_]+)'/g,
];

const usedIcons = (): Map<string, string> => {
	const used = new Map<string, string>();
	for (const [file, source] of Object.entries(sources)) {
		for (const pattern of ICON_PATTERNS) {
			for (const match of source.matchAll(pattern)) used.set(match[1], file);
		}
		// Peta jenis toast -> ikon di src/lib/toast.ts
		const iconMap = source.match(/\bICONS\b[^=]*=\s*\{([^}]*)\}/);
		if (iconMap) for (const match of iconMap[1].matchAll(/'([a-z0-9_]+)'/g)) used.set(match[1], file);
	}
	return used;
};

describe('font ikon Material Symbols', () => {
	it('memuat setiap ikon yang dipakai di kode', () => {
		const subset = new Set(manifest.icons);
		const missing = [...usedIcons()].filter(([name]) => !subset.has(name)).map(([name, file]) => `${name} (${file})`);
		// Tambahkan ke src/assets/fonts/material-symbols.json lalu jalankan `npm run icons`.
		expect(missing).toEqual([]);
	});

	it('menemukan ikon dari semua pola pemakaian', () => {
		const used = usedIcons();
		for (const name of ['chevron_right', 'wc', 'home', 'check_circle', 'expand_more', 'close', 'warning']) {
			expect(used.has(name)).toBe(true);
		}
	});

	it('daftar ikon urut alfabet dan font subset-nya ada', () => {
		expect(manifest.icons).toEqual([...manifest.icons].sort());
		expect(font.startsWith('wOF2')).toBe(true);
	});
});
