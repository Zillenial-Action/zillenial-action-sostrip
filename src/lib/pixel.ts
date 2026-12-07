// Meta & TikTok pixel. `initPixels()` memuat base code dan mengirim PageView; helper lain
// mengirim event berikutnya. Semuanya diam saja bila pixel tidak aktif (ID env kosong).
// Base code dimuat dari modul ini (bukan skrip inline) supaya CSP tidak perlu 'unsafe-inline'.
//
// Setiap event Meta juga punya pasangan dari server (Conversions API di backend). Keduanya
// memakai event_id yang sama supaya Meta menghitungnya sekali:
// - InitiateCheckout ("checkout-{invoice}") dan Purchase ("purchase-{invoice}") dikirim backend
//   sendiri saat checkout dan saat pembayaran lunas.
// - PageView, ViewContent, AddToCart, CompleteRegistration diteruskan lewat POST /api/meta/events.
//
// Antrean `fbq`/`ttq` langsung dibuat, tetapi skrip fbevents.js dan events.js baru dimuat setelah
// interaksi pertama (scroll, sentuh, klik, tombol). Event yang dikirim sebelumnya menunggu di antrean.
// Event konversi (AddToCart, InitiateCheckout, Purchase, CompleteRegistration) memuat skrip seketika.

import { customerAuthHeader } from './api';
import { createScriptGate, onFirstInteraction } from './deferredLoad';

type PixelParams = Record<string, unknown>;

declare global {
	interface Window {
		fbq?: (...args: unknown[]) => void;
		ttq?: { track: (...args: unknown[]) => void };
		/** event_id PageView halaman ini, dibuat initPixels(). */
		__zaPageViewId?: string;
	}
}

const metaPixelId: string = import.meta.env.PUBLIC_META_PIXEL_ID ?? '';
const tiktokPixelId: string = import.meta.env.PUBLIC_TIKTOK_PIXEL_ID ?? '';
const metaEnabled = Boolean(metaPixelId);
const backendUrl = (import.meta.env.PUBLIC_BACKEND_URL ?? '').replace(/\/$/, '');

const FBC_KEY = 'za_fbc';
// Sama dengan masa berlaku cookie _fbc milik Meta.
const FBC_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const FBCLID_PATTERN = /^[A-Za-z0-9_-]{1,450}$/;
const MAX_URL = 500;

const cookie = (name: string): string => {
	const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
	return match ? decodeURIComponent(match[1]) : '';
};

const storedFbc = (): string => {
	try {
		const data = JSON.parse(localStorage.getItem(FBC_KEY) ?? 'null') as { value?: string; at?: number } | null;
		if (!data?.value || !data.at || Date.now() - data.at > FBC_TTL_MS) return '';
		return data.value;
	} catch {
		return '';
	}
};

/**
 * Dipanggil di setiap halaman: simpan click ID iklan (?fbclid=) dalam format fbc.
 * Parameter itu hilang begitu pengunjung pindah halaman, sementara cookie _fbc baru ada
 * setelah pixel selesai dimuat (dan tidak pernah ada bila pixel diblokir).
 */
export const captureFbclid = (): void => {
	const fbclid = new URLSearchParams(window.location.search).get('fbclid') ?? '';
	if (!FBCLID_PATTERN.test(fbclid)) return;
	try {
		const now = Date.now();
		localStorage.setItem(FBC_KEY, JSON.stringify({ value: `fb.1.${now}.${fbclid}`, at: now }));
	} catch {
		// Penyimpanan diblokir: atribusi klik iklan melemah, pembelian tetap jalan.
	}
};

export interface MetaIds {
	fbp?: string;
	fbc?: string;
	source_url: string;
}

/** Data pencocokan Meta untuk dikirim ke backend (cookie pixel tidak ikut lintas origin). */
export const getMetaIds = (): MetaIds => {
	const fbp = cookie('_fbp');
	const fbc = cookie('_fbc') || storedFbc();
	return {
		...(fbp ? { fbp } : {}),
		...(fbc ? { fbc } : {}),
		// Tanpa hash: halaman bayar menaruh token akses transaksi di sana.
		source_url: `${window.location.origin}${window.location.pathname}${window.location.search}`.slice(0, MAX_URL),
	};
};

const newEventId = (prefix: string): string => {
	const random =
		typeof crypto !== 'undefined' && 'randomUUID' in crypto
			? crypto.randomUUID()
			: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
	return `${prefix}-${random}`;
};

const appendScript = (src: string): void => {
	const script = document.createElement('script');
	script.async = true;
	script.src = src;
	document.head.appendChild(script);
};

const scriptGate = createScriptGate(appendScript);
/** Pemicu pemuatan skrip pixel sebelum ada interaksi; diisi oleh initPixels(). */
let loadScriptsNow: () => void = () => scriptGate.open();

/* eslint-disable @typescript-eslint/no-explicit-any -- antrean pixel adalah API pihak ketiga tanpa tipe */

/** Base code Meta Pixel: antrean `fbq` + pemuatan fbevents.js. */
function loadMetaPixel(): void {
	const w = window as any;
	if (w.fbq) return;
	const fbq: any = function (...args: unknown[]) {
		if (fbq.callMethod) fbq.callMethod(...args);
		else fbq.queue.push(args);
	};
	w.fbq = fbq;
	if (!w._fbq) w._fbq = fbq;
	fbq.push = fbq;
	fbq.loaded = true;
	fbq.version = '2.0';
	fbq.queue = [];

	scriptGate.add('https://connect.facebook.net/en_US/fbevents.js');
}

/** Base code TikTok Pixel: antrean `ttq` + pemuatan events.js. */
function loadTiktokPixel(pixelId: string): void {
	const w = window as any;
	const name = 'ttq';
	w.TiktokAnalyticsObject = name;
	const ttq: any = (w[name] = w[name] || []);
	ttq.methods = [
		'page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias',
		'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent',
	];
	ttq.setAndDefer = (target: any, method: string) => {
		target[method] = (...args: unknown[]) => {
			target.push([method, ...args]);
		};
	};
	ttq.methods.forEach((method: string) => ttq.setAndDefer(ttq, method));
	ttq.instance = (id: string) => {
		const instance = ttq._i[id] || [];
		ttq.methods.forEach((method: string) => ttq.setAndDefer(instance, method));
		return instance;
	};
	ttq.load = (id: string, options?: Record<string, unknown>) => {
		const url = 'https://analytics.tiktok.com/i18n/pixel/events.js';
		ttq._i = ttq._i || {};
		ttq._i[id] = [];
		ttq._i[id]._u = url;
		ttq._t = ttq._t || {};
		ttq._t[id] = Date.now();
		ttq._o = ttq._o || {};
		ttq._o[id] = options || {};

		scriptGate.add(`${url}?sdkid=${encodeURIComponent(id)}&lib=${name}`);
	};

	ttq.load(pixelId);
	ttq.page();
}

/* eslint-enable @typescript-eslint/no-explicit-any */

let pixelsReady = false;

/** Muat pixel yang aktif dan kirim PageView. Aman dipanggil berkali-kali. */
export const initPixels = (): void => {
	if (pixelsReady || typeof window === 'undefined') return;
	pixelsReady = true;
	try {
		if (metaPixelId) {
			loadMetaPixel();
			window.fbq?.('init', metaPixelId);
			// event_id yang sama dipakai trackPageViewServer() untuk PageView dari server.
			window.__zaPageViewId = newEventId('pv');
			window.fbq?.('track', 'PageView', {}, { eventID: window.__zaPageViewId });
		}
		if (tiktokPixelId) loadTiktokPixel(tiktokPixelId);
		if (metaPixelId || tiktokPixelId) loadScriptsNow = onFirstInteraction(window, () => scriptGate.open());
	} catch {
		// Tracking tidak boleh mengganggu halaman.
	}
};

const send = (metaEvent: string, tiktokEvent: string, params: PixelParams, eventId?: string, urgent = false) => {
	// Skrip halaman bisa berjalan sebelum skrip layout; pastikan antrean pixel sudah ada.
	initPixels();
	// Konversi sering terjadi tepat sebelum pengunjung pergi; jangan tunggu interaksi.
	if (urgent) loadScriptsNow();
	try {
		window.fbq?.('track', metaEvent, params, eventId ? { eventID: eventId } : undefined);
		window.ttq?.track(tiktokEvent, params, eventId ? { event_id: eventId } : undefined);
	} catch {
		// Tracking tidak boleh mengganggu alur pembelian.
	}
};

/** Teruskan event halaman ke backend untuk Conversions API. Kegagalan diabaikan. */
const sendServer = (eventName: string, eventId: string, extra: Record<string, unknown> = {}) => {
	if (!metaEnabled || !backendUrl) return;
	try {
		void fetch(`${backendUrl}/api/meta/events`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...customerAuthHeader() },
			body: JSON.stringify({ event_name: eventName, event_id: eventId, ...extra, meta: getMetaIds() }),
			// Tetap terkirim walau halaman langsung berpindah (mis. setelah daftar).
			keepalive: true,
		}).catch(() => {});
	} catch {
		// Tracking tidak boleh mengganggu halaman.
	}
};

// Batas tunggu cookie _fbp sebelum event server tetap dikirim tanpanya.
const FBP_WAIT_AFTER_LOAD_MS = 1500;
const FBP_WAIT_MAX_MS = 10000;

/**
 * Kirim event server setelah cookie _fbp kemungkinan sudah ada, supaya Meta bisa mencocokkannya
 * dengan pengunjung. Pada kunjungan pertama _fbp baru dibuat oleh fbevents.js, yang dimuat setelah
 * interaksi pertama; jadi pengiriman menunggu skrip itu, paling lama FBP_WAIT_MAX_MS atau sampai
 * halaman ditinggalkan. Saat ditinggalkan, `pagehide` tidak selalu muncul (mis. pindah aplikasi
 * di iOS), jadi tab tersembunyi juga memicunya. Terkirim sekali saja.
 */
const sendServerWhenFbpReady = (eventName: string, eventId: string, extra: Record<string, unknown> = {}): void => {
	if (!metaEnabled) return;
	let sent = false;
	const fire = () => {
		if (sent) return;
		sent = true;
		sendServer(eventName, eventId, extra);
	};
	if (cookie('_fbp')) {
		fire();
		return;
	}
	scriptGate.onOpen(() => setTimeout(fire, FBP_WAIT_AFTER_LOAD_MS));
	setTimeout(fire, FBP_WAIT_MAX_MS);
	window.addEventListener('pagehide', fire, { once: true });
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') fire();
	});
};

/** Pasangan server dari PageView yang dikirim initPixels() (event_id sama). */
export const trackPageViewServer = (): void => {
	if (!metaEnabled) return;
	sendServerWhenFbpReady('PageView', window.__zaPageViewId ?? newEventId('pv'));
};

interface PixelItem {
	id: string;
	name: string;
	value: number;
}

const commerceParams = (item: PixelItem): PixelParams => ({
	content_id: item.id,
	content_ids: [item.id],
	content_name: item.name,
	content_type: 'product',
	value: item.value,
	currency: 'IDR',
});

// Backend mengambil id/nama/harga event dari database berdasarkan slug, bukan dari browser.
export const trackViewContent = (item: PixelItem, slug: string) => {
	const eventId = newEventId('vc');
	send('ViewContent', 'ViewContent', commerceParams(item), eventId);
	// Biasanya dipanggil saat halaman detail dibuka, sebelum ada interaksi: tunggu _fbp seperti PageView.
	sendServerWhenFbpReady('ViewContent', eventId, { event_slug: slug });
};

/** Pengunjung membuka form checkout sebuah event. */
export const trackAddToCart = (item: PixelItem, slug: string) => {
	const eventId = newEventId('atc');
	send('AddToCart', 'AddToCart', commerceParams(item), eventId, true);
	// Skrip pixel baru saja dimuat oleh event ini: beri waktu fbevents.js membuat _fbp.
	sendServerWhenFbpReady('AddToCart', eventId, { event_slug: slug });
};

/** Akun customer baru. Dipanggil setelah token disimpan: backend butuh token untuk mengenali akunnya. */
export const trackCompleteRegistration = (customerId: number) => {
	const eventId = `register-${customerId}`;
	send('CompleteRegistration', 'CompleteRegistration', { status: true }, eventId, true);
	sendServerWhenFbpReady('CompleteRegistration', eventId);
};

export const trackInitiateCheckout = (item: PixelItem, invoice: string) =>
	send('InitiateCheckout', 'InitiateCheckout', commerceParams(item), `checkout-${invoice}`, true);

export const trackPurchase = (item: PixelItem, invoice: string) =>
	send('Purchase', 'CompletePayment', commerceParams(item), `purchase-${invoice}`, true);
