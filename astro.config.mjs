// @ts-check
import { defineConfig } from 'astro/config';

// Situs statis murni (CSR): semua data di-fetch di browser.
// Tidak ada adapter/SSR — output berupa HTML statis yang bisa di-deploy ke Vercel.
export default defineConfig({
	// Dipakai untuk URL absolut di canonical dan Open Graph.
	site: 'https://sostrip.zillenialaction.id',
	output: 'static',
	vite: {
		build: {
			// Skrip kecil jangan disisipkan inline ke HTML: CSP situs ini melarang skrip inline
			// (src/lib/csp.ts), jadi semua skrip harus berupa berkas di /_astro/.
			assetsInlineLimit: 0,
		},
	},
});
