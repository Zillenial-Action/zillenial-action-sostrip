import { describe, expect, it } from 'vitest';
import { boldenSemiboldFallbacks, deferWebFontFaces, mergeWeightVariants } from '../src/integrations/deferWebFontFaces';

const webFace = '@font-face{font-family:Inter-abc;src:url("/_astro/fonts/123.woff2") format("woff2");font-display:swap;font-weight:400;}';
const fallbackFace = '@font-face{font-family:"Inter-abc fallback: Arial";src:local("Arial");size-adjust:107%;}';
const iconFace = "@font-face{font-family:'Material Symbols Outlined';src:url(/_astro/material-symbols.X.woff2) format('woff2')}";
const page = (style: string) => `<html><head><style>${style}</style></head><body>Halo</body></html>`;

describe('deferWebFontFaces', () => {
	it('memindahkan @font-face web font ke template, cadangan dan variabelnya tetap aktif', () => {
		const html = page(`${webFace}${fallbackFace}:root{--font-inter:Inter-abc,"Inter-abc fallback: Arial",sans-serif;}`);
		const result = deferWebFontFaces(html);

		const [active, deferred] = result.split('<template data-deferred-fonts>');
		expect(active).not.toContain('/_astro/fonts/');
		expect(active).toContain(fallbackFace);
		expect(active).toContain('--font-inter:');
		expect(deferred).toBe(`<style>${webFace}</style></template><noscript><style>${webFace}</style></noscript></head><body>Halo</body></html>`);
	});

	it('tidak menunda font ikon dan tidak mengubah halaman tanpa <Font />', () => {
		const html = page(iconFace);
		expect(deferWebFontFaces(html)).toBe(html);
	});

	it('menggabungkan bobot yang memakai berkas sama supaya berkas tidak diunduh berkali-kali', () => {
		const face = (file: string, weight: string, style = 'normal') =>
			`@font-face{font-family:H-1;src:url("/_astro/fonts/${file}.woff2") format("woff2");font-display:swap;font-weight:${weight};font-style:${style};}`;
		const html = page(`${face('a', '400')}${face('a', '700')}${face('a', '600')}${face('a', '900', 'italic')}${face('b', '900', 'italic')}:root{--font-h:H-1;}`);

		const deferred = deferWebFontFaces(html).split('<template data-deferred-fonts><style>')[1].split('</style>')[0];
		expect(deferred).toBe(`${face('a', '400 700')}${face('a', '900', 'italic')}${face('b', '900', 'italic')}`);
	});

	it('menggagalkan build bila format keluaran <Font /> tidak dikenali lagi', () => {
		const html = page(':root{--font-inter:Inter-abc,sans-serif;}');
		expect(() => deferWebFontFaces(html)).toThrow(/tidak ditemukan/);
	});
});

describe('mergeWeightVariants', () => {
	it('tidak menggabungkan bobot kata kunci atau @font-face tanpa font-weight', () => {
		const bold = '@font-face{font-family:X;src:url(/_astro/fonts/x.woff2);font-weight:bold;}';
		const none = '@font-face{font-family:X;src:url(/_astro/fonts/x.woff2);}';
		expect(mergeWeightVariants([bold, bold, none])).toEqual([bold, bold, none]);
	});
});

describe('boldenSemiboldFallbacks', () => {
	const fallback = (weight: string, src = 'local("Arial")') =>
		`@font-face{font-family:"Inter-abc fallback: Arial";src:${src};font-display:swap;font-weight:${weight};font-style:normal;size-adjust:107.1194%;ascent-override:90.4365%;descent-override:22.518%;line-gap-override:0%;}`;

	it('bobot 600 memakai Arial Bold dengan ukuran dikoreksi supaya lebar teks tetap sama', () => {
		const result = boldenSemiboldFallbacks(fallback('600'));
		expect(result).toContain('src:local("Arial Bold"),local("Arial-BoldMT");');
		expect(result).toContain('font-family:"Inter-abc fallback: Arial";');
		// Rasio sama dengan yang dipakai Astro untuk Hanken 700 (100.9419% → 93.7538%).
		expect(result).toContain(`size-adjust:${Number(((107.1194 * 913) / 983).toFixed(4))}%`);
		expect(result).toContain(`ascent-override:${Number(((90.4365 * 983) / 913).toFixed(4))}%`);
		expect(result).toContain('line-gap-override:0%');
	});

	it('bobot 400 dan fallback yang sudah Arial Bold dibiarkan', () => {
		expect(boldenSemiboldFallbacks(fallback('400'))).toBe(fallback('400'));
		const bold = fallback('700', 'local("Arial Bold"),local("Arial-BoldMT")');
		expect(boldenSemiboldFallbacks(bold)).toBe(bold);
	});

	it('fallback Arial Bold bawaan Astro diberi cadangan nama PostScript, tanpa dobel', () => {
		const astroBold = fallback('900', 'local("Arial Bold")');
		const result = boldenSemiboldFallbacks(astroBold);
		expect(result).toBe(fallback('900', 'local("Arial Bold"),local("Arial-BoldMT")'));
		expect(boldenSemiboldFallbacks(result)).toBe(result);
	});

	it('diterapkan oleh deferWebFontFaces pada fallback yang tetap aktif', () => {
		const html = page(`${webFace}${fallback('600')}:root{--font-inter:Inter-abc,"Inter-abc fallback: Arial",sans-serif;}`);
		const [active] = deferWebFontFaces(html).split('<template data-deferred-fonts>');
		expect(active).toContain('local("Arial Bold")');
	});
});
