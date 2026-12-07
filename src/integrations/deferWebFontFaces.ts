// Web font (Hanken Grotesk, Inter) baru dimuat setelah first contentful paint.
//
// <Font /> dari Astro menulis @font-face web font, @font-face cadangan (Arial yang ukurannya
// disesuaikan), dan variabel CSS --font-*. Setelah build, @font-face web font dipindah ke
// <template data-deferred-fonts>; cadangan dan variabelnya tetap aktif. Halaman pertama kali
// tampil dengan font cadangan, lalu src/lib/deferredFonts.ts mengaktifkan template itu sehingga
// font asli dimuat dan menggantikannya (font-display: swap). Hasilnya, unduhan font tidak lagi
// menahan tampilan pertama (FCP/LCP). Ikon Material Symbols tidak ikut ditunda (bukan /_astro/fonts/).

/** @font-face yang berkasnya disajikan Fonts API Astro dari /_astro/fonts/. */
const WEB_FONT_FACE = /@font-face\s*\{[^}]*url\(\s*["']?\/_astro\/fonts\/[^}]*\}/g;
/** Penanda keluaran <Font />: variabel CSS font yang didaftarkan di astro.config.mjs. */
const FONT_VARIABLE = /:root\s*\{\s*--font-[a-z-]+\s*:/;

export const DEFERRED_FONTS_ATTRIBUTE = 'data-deferred-fonts';

const FONT_WEIGHT = /font-weight\s*:\s*([^;}]+);?/;

/**
 * Gabungkan @font-face yang hanya berbeda font-weight (berkas, gaya, dan unicode-range sama)
 * menjadi satu dengan rentang bobot. Astro menulis satu @font-face per bobot walau semuanya
 * menunjuk berkas variable font yang sama, dan Chrome bisa mengunduh berkas itu berkali-kali
 * bila beberapa bobot diminta bersamaan.
 *
 * Akibatnya bobot di antara yang didaftarkan (mis. 500 untuk Inter 400 dan 600) kini digambar
 * pada bobot sebenarnya, bukan dibulatkan ke 400. Pakai hanya bobot yang ada di astro.config.mjs.
 */
export function mergeWeightVariants(faces: string[]): string[] {
	const groups = new Map<string, { face: string; weights: number[] | null }>();
	for (const face of faces) {
		const weight = face.match(FONT_WEIGHT)?.[1].trim();
		const values = weight?.split(/\s+/).map(Number) ?? [];
		const numeric = values.length > 0 && values.every((value) => Number.isFinite(value));
		// Tanpa bobot angka (mis. "bold"), jangan digabung: kunci unik per @font-face.
		const key = numeric ? face.replace(FONT_WEIGHT, '') : `${groups.size}:${face}`;
		const group = groups.get(key);
		if (group?.weights && numeric) group.weights.push(...values);
		else groups.set(key, { face, weights: numeric ? values : null });
	}
	return [...groups.values()].map(({ face, weights }) => {
		if (!weights) return face;
		const min = Math.min(...weights);
		const max = Math.max(...weights);
		return face.replace(FONT_WEIGHT, `font-weight:${min === max ? min : `${min} ${max}`};`);
	});
}

// Lebar rata-rata glyph Arial dan Arial Bold (unitsPerEm 2048), sama dengan tabel metrik Astro
// (node_modules/astro/dist/assets/fonts/infra/system-fallbacks-provider.js).
const ARIAL_WIDTH = 913;
const ARIAL_BOLD_WIDTH = 983;
const SEMIBOLD_FALLBACK = /@font-face\s*\{[^}]*src:\s*local\(\s*["']Arial["']\s*\)[^}]*\}/g;

const scaleDescriptor = (face: string, name: string, factor: number): string =>
	face.replace(new RegExp(`(${name}\\s*:\\s*)([0-9.]+)%`), (_, prefix: string, value: string) => `${prefix}${Number((Number(value) * factor).toFixed(4))}%`);

/**
 * Font cadangan bobot 500–699 (mis. 600) dibuat Astro dari Arial reguler, sedangkan @font-face-nya
 * menyatakan bobot 600, jadi browser tidak menebalkannya: teks tebal tampil tipis sampai web font
 * aktif, atau selamanya bila unduhan font gagal. Ganti sumbernya ke Arial Bold dengan ukuran yang
 * dikoreksi rasio lebar Arial/Arial Bold (cara yang sama dengan Astro untuk bobot ≥ 700), sehingga
 * lebar teks tetap sama dengan sebelumnya dan pergantian font tidak menggeser tata letak.
 *
 * Nama lengkap "Arial Bold" juga tidak selalu dikenali `local()` (Chrome di Windows gagal memuatnya),
 * jadi setiap sumber Arial Bold diberi cadangan nama PostScript "Arial-BoldMT".
 */
export function boldenSemiboldFallbacks(html: string): string {
	return html
		.replace(SEMIBOLD_FALLBACK, (face) => {
			const weight = Number(face.match(FONT_WEIGHT)?.[1].trim());
			if (!(weight >= 500 && weight < 700)) return face;
			const shrink = ARIAL_WIDTH / ARIAL_BOLD_WIDTH;
			let bold = face.replace(/src:\s*local\(\s*["']Arial["']\s*\)/, 'src:local("Arial Bold")');
			bold = scaleDescriptor(bold, 'size-adjust', shrink);
			for (const name of ['ascent-override', 'descent-override', 'line-gap-override']) bold = scaleDescriptor(bold, name, 1 / shrink);
			return bold;
		})
		.replace(/local\(\s*["']Arial Bold["']\s*\)(?!\s*,\s*local\(\s*["']Arial-BoldMT["']\s*\))/g, 'local("Arial Bold"),local("Arial-BoldMT")');
}

/**
 * Pindahkan @font-face web font ke dalam <template data-deferred-fonts> di <head>.
 * Halaman tanpa keluaran <Font /> dikembalikan apa adanya. Melempar error bila keluaran <Font />
 * ada tetapi @font-face-nya tidak dikenali (format Astro berubah), supaya build gagal terang-terangan.
 */
export function deferWebFontFaces(html: string): string {
	if (!FONT_VARIABLE.test(html)) return html;

	const faces = html.match(WEB_FONT_FACE) ?? [];
	if (faces.length === 0) {
		throw new Error('deferWebFonts: keluaran <Font /> ada, tetapi @font-face dari /_astro/fonts/ tidak ditemukan.');
	}
	if (!html.includes('</head>')) throw new Error('deferWebFonts: </head> tidak ditemukan.');

	const withoutFaces = boldenSemiboldFallbacks(html.replace(WEB_FONT_FACE, ''));
	const style = `<style>${mergeWeightVariants(faces).join('')}</style>`;
	// Tanpa JavaScript template tidak pernah diaktifkan; <noscript> tetap memuat font aslinya.
	const deferred = `<template ${DEFERRED_FONTS_ATTRIBUTE}>${style}</template><noscript>${style}</noscript>`;
	return withoutFaces.replace('</head>', `${deferred}</head>`);
}
