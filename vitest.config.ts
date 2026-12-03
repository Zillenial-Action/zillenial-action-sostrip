import { defineConfig } from 'vitest/config';

// Unit test untuk fungsi murni di src/lib (tanpa DOM). Jalankan: npm test
export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node',
	},
});
