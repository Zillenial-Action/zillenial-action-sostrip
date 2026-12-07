import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Test berjalan tanpa DOM; window dan document tiruan cukup untuk jalur yang dipakai pixel.ts.
// Pixel aktif lewat ID dummy, jadi tidak ada request ke Meta/TikTok sungguhan.

type FakeDocument = EventTarget & { cookie: string; visibilityState: string };

let scripts: string[];
let fetchMock: ReturnType<typeof vi.fn>;
let win: EventTarget & { fbq?: { queue: unknown[][] }; __zaPageViewId?: string };
let doc: FakeDocument;

const loadPixel = () => import('../src/lib/pixel');

const sentBodies = () =>
	fetchMock.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>);

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	vi.stubEnv('PUBLIC_META_PIXEL_ID', '111');
	vi.stubEnv('PUBLIC_TIKTOK_PIXEL_ID', 'TT222');
	vi.stubEnv('PUBLIC_BACKEND_URL', 'https://backend.test');

	scripts = [];
	fetchMock = vi.fn(() => Promise.resolve(new Response('{}')));
	win = Object.assign(new EventTarget(), {
		location: { origin: 'https://sostrip.test', pathname: '/', search: '', hash: '' },
	});
	doc = Object.assign(new EventTarget(), {
		cookie: '',
		visibilityState: 'visible',
		head: { appendChild: (el: { src: string }) => scripts.push(el.src) },
		createElement: () => ({ async: false, src: '' }),
	});
	const storage = new Map<string, string>();
	vi.stubGlobal('window', win);
	vi.stubGlobal('document', doc);
	vi.stubGlobal('fetch', fetchMock);
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

describe('pemuatan skrip pixel', () => {
	it('menunggu interaksi pertama, lalu memuat skrip Meta dan TikTok sekali saja', async () => {
		const { initPixels } = await loadPixel();
		initPixels();

		expect(scripts).toEqual([]);
		expect(win.fbq?.queue.map((args) => args[1])).toEqual(['111', 'PageView']);

		win.dispatchEvent(new Event('scroll'));
		win.dispatchEvent(new Event('pointerdown'));
		expect(scripts).toHaveLength(2);
		expect(scripts[0]).toBe('https://connect.facebook.net/en_US/fbevents.js');
		expect(scripts[1]).toContain('analytics.tiktok.com/i18n/pixel/events.js?sdkid=TT222');
	});

	it('memuat skrip seketika untuk event konversi walau belum ada interaksi', async () => {
		const { initPixels, trackPurchase } = await loadPixel();
		initPixels();
		trackPurchase({ id: '7', name: 'Trip', value: 150000 }, 'INV-1');

		expect(scripts).toHaveLength(2);
		const purchase = win.fbq?.queue.find((args) => args[1] === 'Purchase');
		expect(purchase?.[3]).toEqual({ eventID: 'purchase-INV-1' });

		win.dispatchEvent(new Event('scroll'));
		expect(scripts).toHaveLength(2);
	});

	it('tidak memuat apa pun bila pixel tidak aktif', async () => {
		vi.stubEnv('PUBLIC_META_PIXEL_ID', '');
		vi.stubEnv('PUBLIC_TIKTOK_PIXEL_ID', '');
		const { initPixels, trackPurchase } = await loadPixel();
		initPixels();
		trackPurchase({ id: '7', name: 'Trip', value: 150000 }, 'INV-1');
		win.dispatchEvent(new Event('scroll'));

		expect(scripts).toEqual([]);
	});
});

describe('trackPageViewServer', () => {
	it('mengirim seketika bila cookie _fbp sudah ada, memakai event_id PageView browser', async () => {
		doc.cookie = '_fbp=fb.1.1.2';
		const { initPixels, trackPageViewServer } = await loadPixel();
		initPixels();
		trackPageViewServer();

		expect(sentBodies()).toHaveLength(1);
		expect(sentBodies()[0]).toMatchObject({ event_name: 'PageView', event_id: win.__zaPageViewId });
	});

	it('kunjungan pertama: menunggu skrip pixel termuat, lalu mengirim sekali', async () => {
		const { initPixels, trackPageViewServer } = await loadPixel();
		initPixels();
		trackPageViewServer();
		expect(fetchMock).not.toHaveBeenCalled();

		win.dispatchEvent(new Event('scroll'));
		vi.advanceTimersByTime(1499);
		expect(fetchMock).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(sentBodies()).toHaveLength(1);

		vi.advanceTimersByTime(10000);
		win.dispatchEvent(new Event('pagehide'));
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('tanpa interaksi: tetap terkirim sekali setelah batas tunggu', async () => {
		const { initPixels, trackPageViewServer } = await loadPixel();
		initPixels();
		trackPageViewServer();

		vi.advanceTimersByTime(10000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('terkirim saat halaman disembunyikan (pindah aplikasi) atau ditinggalkan, tidak dobel', async () => {
		const { initPixels, trackPageViewServer } = await loadPixel();
		initPixels();
		trackPageViewServer();

		doc.dispatchEvent(new Event('visibilitychange'));
		expect(fetchMock).not.toHaveBeenCalled();

		doc.visibilityState = 'hidden';
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(fetchMock).toHaveBeenCalledTimes(1);

		win.dispatchEvent(new Event('pagehide'));
		vi.advanceTimersByTime(10000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe('trackViewContent', () => {
	it('event server menunggu _fbp seperti PageView, membawa slug dan event_id yang sama dengan browser', async () => {
		const { initPixels, trackViewContent } = await loadPixel();
		initPixels();
		trackViewContent({ id: '7', name: 'Trip', value: 150000 }, 'trip-pantai');

		const browserEvent = win.fbq?.queue.find((args) => args[1] === 'ViewContent');
		expect(fetchMock).not.toHaveBeenCalled();

		doc.cookie = '_fbp=fb.1.1.2';
		win.dispatchEvent(new Event('scroll'));
		vi.advanceTimersByTime(1500);
		expect(sentBodies()).toHaveLength(1);
		expect(sentBodies()[0]).toMatchObject({
			event_name: 'ViewContent',
			event_slug: 'trip-pantai',
			event_id: (browserEvent?.[3] as { eventID: string }).eventID,
			meta: { fbp: 'fb.1.1.2' },
		});

		vi.advanceTimersByTime(10000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe('trackAddToCart', () => {
	it('memuat skrip seketika, tetapi event server menunggu _fbp dari skrip itu', async () => {
		const { trackAddToCart } = await loadPixel();
		trackAddToCart({ id: '7', name: 'Trip', value: 150000 }, 'trip-pantai');

		expect(scripts).toHaveLength(2);
		expect(fetchMock).not.toHaveBeenCalled();

		doc.cookie = '_fbp=fb.1.1.2';
		vi.advanceTimersByTime(1500);
		expect(sentBodies()).toHaveLength(1);
		expect(sentBodies()[0]).toMatchObject({ event_name: 'AddToCart', event_slug: 'trip-pantai', meta: { fbp: 'fb.1.1.2' } });
	});
});
