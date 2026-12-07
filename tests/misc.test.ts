import { describe, expect, it } from 'vitest';
import { isValidEmail, safeNextPath, validateStrongPassword } from '../src/lib/auth-form';
import { buildCsp } from '../src/lib/csp';
import { eventFallbackUrl, eventUrl, isEventSlug, slugFromEventPath } from '../src/lib/eventUrl';
import { formatDateMedium, formatRupiah } from '../src/lib/format';

const plain = (text: string) => text.replace(/\s/g, ' ');

describe('format', () => {
	it('memformat Rupiah tanpa desimal', () => {
		expect(plain(formatRupiah(499000))).toBe('Rp 499.000');
		expect(plain(formatRupiah(0))).toBe('Rp 0');
	});

	it('memformat tanggal dalam WIB dan memakai cadangan untuk nilai kosong/tidak valid', () => {
		expect(formatDateMedium('2026-11-16T18:30:00Z')).toBe('17 Nov 2026');
		expect(formatDateMedium(null)).toBe('Tanggal belum tersedia');
		expect(formatDateMedium('4 Desember', '4 Desember')).toBe('4 Desember');
	});
});

describe('auth-form', () => {
	it('hanya menerima redirect ke path internal', () => {
		expect(safeNextPath('/akun')).toBe('/akun');
		expect(safeNextPath('/fundraiser?x=1')).toBe('/fundraiser?x=1');
		expect(safeNextPath('//evil.test')).toBe('/akun');
		expect(safeNextPath('/\\evil.test')).toBe('/akun');
		expect(safeNextPath('https://evil.test')).toBe('/akun');
		expect(safeNextPath(null, '/x')).toBe('/x');
	});

	it('memeriksa aturan password', () => {
		expect(validateStrongPassword('Pendek1!')).toMatch(/15 sampai 72/);
		expect(validateStrongPassword('semuahurufkecil123!')).toMatch(/huruf besar/);
		expect(validateStrongPassword('TanpaAngkaSamaSekali!')).toMatch(/angka/);
		expect(validateStrongPassword('TanpaSimbolSama12345')).toMatch(/simbol/);
		expect(validateStrongPassword('PasswordKuat12345!')).toBe('');
	});

	it('memeriksa format email', () => {
		expect(isValidEmail('a@b.co')).toBe(true);
		expect(isValidEmail('a@b')).toBe(false);
		expect(isValidEmail('a b@c.co')).toBe(false);
	});
});

describe('eventUrl', () => {
	it('membuat alamat kanonik dan cadangan', () => {
		expect(eventUrl('saba-baduy')).toBe('/events/saba-baduy');
		expect(eventFallbackUrl('saba-baduy')).toBe('/events/detail?slug=saba-baduy');
	});

	it('mengenali slug dari path, dengan atau tanpa garis miring penutup', () => {
		expect(slugFromEventPath('/events/saba-baduy')).toBe('saba-baduy');
		expect(slugFromEventPath('/events/saba-baduy/')).toBe('saba-baduy');
	});

	it('menolak path yang bukan halaman event', () => {
		expect(slugFromEventPath('/events')).toBeNull();
		expect(slugFromEventPath('/events/detail')).toBeNull();
		expect(slugFromEventPath('/events/a/b')).toBeNull();
		expect(slugFromEventPath('/akun')).toBeNull();
		expect(slugFromEventPath('/events/%E0%A4%A')).toBeNull();
		expect(slugFromEventPath('/events/a%2F..%2Fb')).toBeNull();
	});

	it('menolak slug yang bentrok dengan halaman lain', () => {
		expect(isEventSlug('saba-baduy-vol2')).toBe(true);
		expect(isEventSlug('detail')).toBe(false);
		expect(isEventSlug('a/b')).toBe(false);
		expect(isEventSlug('')).toBe(false);
	});
});

describe('buildCsp', () => {
	it('tidak mengizinkan skrip inline di produksi', () => {
		const csp = buildCsp({ backendOrigin: 'https://api.example.test', metaPixel: true, tiktokPixel: true });
		const script = csp.split('; ').find((directive) => directive.startsWith('script-src'));
		expect(script).toBe("script-src 'self' https://connect.facebook.net https://analytics.tiktok.com");
		expect(csp).toContain("connect-src 'self' https://api.example.test https://www.facebook.com");
		expect(csp).toContain("object-src 'none'");
	});

	it('mengizinkan endpoint yang dihubungi skrip pixel, agar konsol bebas error CSP', () => {
		const csp = buildCsp({ metaPixel: true, tiktokPixel: true });
		const connect = csp.split('; ').find((directive) => directive.startsWith('connect-src')) ?? '';
		expect(connect).toContain('https://*.conversionsapigateway.com');
		expect(connect).toContain('https://*.tiktokw.us');
		expect(connect).not.toContain('run.app');
	});

	it('hanya membuka domain pixel yang aktif', () => {
		const csp = buildCsp({ backendOrigin: 'https://api.example.test' });
		expect(csp).not.toContain('facebook');
		expect(csp).not.toContain('conversionsapigateway');
		expect(csp).not.toContain('tiktok');
		expect(csp).toContain("script-src 'self';");
	});

	it('memakai font dari situs sendiri saja', () => {
		const csp = buildCsp();
		expect(csp).toContain("font-src 'self';");
		expect(csp).toContain("style-src 'self' 'unsafe-inline';");
		expect(csp).not.toContain('googleapis');
		expect(csp).not.toContain('gstatic');
	});

	it('melonggarkan skrip inline dan websocket hanya di mode dev', () => {
		const csp = buildCsp({ dev: true });
		expect(csp).toContain("script-src 'self' 'unsafe-inline'");
		expect(csp).toContain('ws:');
	});
});
