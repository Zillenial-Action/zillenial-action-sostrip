import { describe, expect, it } from 'vitest';

// Web font dipasang lewat Fonts API Astro dengan nama keluarga ber-hash (mis. "Inter-e22a…"),
// jadi nama asli seperti `Inter` di CSS tidak lagi cocok dengan font mana pun dan teks diam-diam
// jatuh ke font sistem. Pakai var(--font-inter) / var(--font-hanken).

const sources = {
	...import.meta.glob<string>('../src/**/*.{astro,css,ts,js,mjs}', { query: '?raw', import: 'default', eager: true }),
	...import.meta.glob<string>('../tailwind.config.mjs', { query: '?raw', import: 'default', eager: true }),
};

// Starter bawaan Astro yang tidak dipakai halaman mana pun.
const IGNORED = new Set(['../src/components/Welcome.astro']);

const LITERAL_FAMILY = [
	// font: 400 13px/18px Inter, sans-serif  |  font-family: 'Hanken Grotesk', sans-serif
	/\bfont(?:-family)?\s*:[^;{}]*?(?:\bInter\b|Hanken Grotesk)/g,
	// fontFamily di konfigurasi Tailwind: ['Inter'] / ["Hanken Grotesk"]
	/['"](?:Inter|Hanken Grotesk)['"]/g,
];

const literalFamilies = (source: string): string[] =>
	LITERAL_FAMILY.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[0]));

// Kelas bobot Tailwind ke angkanya; yang tidak terdaftar di sini tidak dipakai proyek.
const TAILWIND_WEIGHTS: Record<string, string> = {
	thin: '100',
	extralight: '200',
	light: '300',
	normal: '400',
	medium: '500',
	semibold: '600',
	bold: '700',
	extrabold: '800',
	black: '900',
};

/** Bobot yang diminta untuk web font: `font-weight: N`, `font: N … var(--font-*)`, dan kelas Tailwind. */
const usedWeights = (source: string): string[] => [
	...[...source.matchAll(/\bfont-weight\s*:\s*([0-9]{3})\b/g)].map((match) => match[1]),
	...[...source.matchAll(/\bfont\s*:\s*(?:(?:normal|italic|oblique|small-caps)\s+)*([0-9]{3})\b[^;{}]*var\(--font-/g)].map((match) => match[1]),
	...[...source.matchAll(/(?<![\w-])font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)(?![\w-])/g)].map(
		(match) => TAILWIND_WEIGHTS[match[1]],
	),
	...[...source.matchAll(/fontWeight:\s*'([0-9]{3})'/g)].map((match) => match[1]),
	// Kelas arbitrer Tailwind: font-[500]
	...[...source.matchAll(/(?<![\w-])font-\[([0-9]{3})\]/g)].map((match) => match[1]),
];

// Bobot per keluarga sesuai astro.config.mjs. Bobot lain digambar dengan bobot terdekat
// (mis. Inter 700 tampil 600), jadi tulis bobot yang benar-benar tampil.
const FAMILY_WEIGHTS: Record<string, Set<string>> = {
	'--font-inter': new Set(['400', '600']),
	'--font-hanken': new Set(['400', '600', '700', '900']),
};

/** Blok CSS `{ … }` yang memakai variabel font, beserta bobot yang dimintanya. */
const familyWeightMismatches = (source: string): string[] =>
	[...source.matchAll(/\{[^{}]*\}/g)].flatMap(([block]) =>
		Object.entries(FAMILY_WEIGHTS)
			.filter(([variable]) => block.includes(`var(${variable})`))
			.flatMap(([variable, allowed]) =>
				[
					...[...block.matchAll(/\bfont-weight\s*:\s*([0-9]{3})\b/g)],
					...[...block.matchAll(/\bfont\s*:\s*(?:(?:normal|italic|oblique|small-caps)\s+)*([0-9]{3})\b/g)],
				]
					.map((match) => match[1])
					.filter((weight) => !allowed.has(weight))
					.map((weight) => `${variable} ${weight}`),
			),
	);

describe('nama font di CSS', () => {
	it('bobot di CSS tersedia untuk keluarga font yang dipakai blok itu', () => {
		expect(familyWeightMismatches('.a { font: 700 13px/18px var(--font-inter); }')).toEqual(['--font-inter 700']);
		expect(familyWeightMismatches('.b { font: 700 13px/18px var(--font-hanken); }')).toEqual([]);

		const offenders = Object.entries(sources)
			.filter(([file]) => !IGNORED.has(file))
			.flatMap(([file, source]) => familyWeightMismatches(source).map((mismatch) => `${file}: ${mismatch}`));
		expect(offenders).toEqual([]);
	});

	it('mengenali nama keluarga yang ditulis langsung', () => {
		expect(literalFamilies('.a { font: 400 13px/18px Inter, sans-serif; }')).toHaveLength(1);
		expect(literalFamilies(".b { font-family: 'Hanken Grotesk', sans-serif; }")).toHaveLength(2);
		expect(literalFamilies(".c { font: 700 13px/18px var(--font-inter); font-family: var(--font-hanken); }")).toEqual([]);
	});

	it('hanya memakai bobot yang didaftarkan di astro.config.mjs', () => {
		// @font-face web font memakai rentang bobot (src/integrations/deferWebFontFaces.ts), jadi bobot
		// lain (500, 800, …) kini digambar apa adanya, tidak lagi dibulatkan seperti dulu.
		const allowed = new Set(['400', '600', '700', '900']);
		const offenders = Object.entries(sources)
			.filter(([file]) => !IGNORED.has(file))
			.flatMap(([file, source]) =>
				usedWeights(source)
					.filter((weight) => !allowed.has(weight))
					.map((weight) => `${file}: ${weight}`),
			);
		expect(offenders).toEqual([]);
	});

	it('semua berkas memakai variabel font, bukan nama keluarga', () => {
		const offenders = Object.entries(sources)
			.filter(([file]) => !IGNORED.has(file))
			.flatMap(([file, source]) => literalFamilies(source).map((match) => `${file}: ${match}`));
		expect(offenders).toEqual([]);
	});
});
