// Dipakai saat build (getStaticPaths) untuk mengetahui event apa saja yang perlu di-prerender.
// Tidak dijalankan di browser.

import type { EventListItem, EventListResponse } from './api';

const PER_PAGE = 50;
const MAX_PAGES = 40;
const TIMEOUT_MS = 15_000;
/** Total sekitar 2 menit: cukup untuk menunggu backend yang sedang berganti versi. */
const RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 30_000, 60_000];

async function fetchPage(base: string, page: number): Promise<EventListResponse> {
	const res = await fetch(`${base}/api/events?per_page=${PER_PAGE}&page=${page}`, {
		headers: { Accept: 'application/json' },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return (await res.json()) as EventListResponse;
}

/**
 * Semua event dari API. Bila API tetap tidak menjawab, build digagalkan supaya versi lama tetap
 * tayang; tanpa itu semua tautan /events/<slug> menjadi 404 tanpa preview. Pengecualiannya
 * `astro dev` dan backend lokal, yang sering memang tidak dinyalakan: lanjut tanpa halaman per event.
 */
export async function fetchEventsForBuild(): Promise<EventListItem[]> {
	const base = (import.meta.env.PUBLIC_BACKEND_URL ?? '').replace(/\/$/, '');
	if (!base) {
		console.warn('[build] PUBLIC_BACKEND_URL kosong: halaman /events/<slug> tidak di-prerender.');
		return [];
	}

	const isLocal = import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(new URL(base).hostname);
	const delays = isLocal ? [] : RETRY_DELAYS_MS;
	const events: EventListItem[] = [];
	let attempt = 0;

	for (let page = 1; page <= MAX_PAGES;) {
		try {
			const body = await fetchPage(base, page);
			events.push(...body.data);
			if (page >= (body.meta?.last_page ?? 1)) break;
			page++;
		} catch (error) {
			const message = `[build] Gagal mengambil daftar event (${String(error)})`;
			if (attempt < delays.length) {
				console.warn(`${message}, dicoba lagi dalam ${delays[attempt] / 1000} detik.`);
				await new Promise((resolve) => setTimeout(resolve, delays[attempt++]));
			} else if (isLocal) {
				console.warn(`${message}: ${events.length} event di-prerender.`);
				break;
			} else {
				throw new Error(`${message}. Pastikan backend hidup, lalu deploy ulang.`, { cause: error });
			}
		}
	}
	return events;
}
