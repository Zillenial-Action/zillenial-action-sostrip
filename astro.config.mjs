// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import deferWebFonts from './src/integrations/deferWebFonts.mjs';

// Situs statis murni (CSR): semua data di-fetch di browser.
// Tidak ada adapter/SSR — output berupa HTML statis yang bisa di-deploy ke Vercel.
export default defineConfig({
	// Dipakai untuk URL absolut di canonical dan Open Graph.
	site: 'https://sostrip.zillenialaction.id',
	output: 'static',
	// Web font dimuat setelah tampilan pertama; lihat src/integrations/deferWebFontFaces.ts.
	integrations: [deferWebFonts()],
	build: {
		// CSS disisipkan ke <head> supaya tidak ada request CSS yang menahan render pertama.
		// CSP mengizinkan style inline (src/lib/csp.ts), berbeda dengan skrip.
		inlineStylesheets: 'always',
	},
	// Font diunduh dari Google saat build lalu disajikan dari /_astro/ (satu origin, cache permanen).
	// Bobot mengikuti yang dipakai halaman; Inter memang hanya 400 dan 600.
	fonts: [
		{
			provider: fontProviders.google(),
			name: 'Hanken Grotesk',
			cssVariable: '--font-hanken',
			weights: [400, 600, 700, 900],
			styles: ['normal'],
			subsets: ['latin'],
			fallbacks: ['sans-serif'],
		},
		{
			provider: fontProviders.google(),
			name: 'Hanken Grotesk',
			cssVariable: '--font-hanken',
			weights: [900],
			styles: ['italic'],
			subsets: ['latin'],
			fallbacks: ['sans-serif'],
		},
		{
			provider: fontProviders.google(),
			name: 'Inter',
			cssVariable: '--font-inter',
			weights: [400, 600],
			styles: ['normal'],
			subsets: ['latin'],
			fallbacks: ['sans-serif'],
		},
	],
	vite: {
		build: {
			// Skrip kecil jangan disisipkan inline ke HTML: CSP situs ini melarang skrip inline
			// (src/lib/csp.ts), jadi semua skrip harus berupa berkas di /_astro/.
			assetsInlineLimit: 0,
		},
	},
});
