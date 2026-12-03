// Dipakai saat build (getStaticPaths) untuk mengetahui event apa saja yang perlu di-prerender.
// Tidak dijalankan di browser.

import type { EventListItem, EventListResponse } from './api';

const PER_PAGE = 50;
const MAX_PAGES = 40;
const TIMEOUT_MS = 15_000;

/**
 * Semua event dari API. Bila API tidak bisa dihubungi, kembalikan daftar kosong dan biarkan
 * build berlanjut: tautan /events/<slug> tetap berfungsi lewat pengalihan di halaman 404 ke
 * /events/detail?slug=<slug>, hanya tanpa preview per event.
 */
export async function fetchEventsForBuild(): Promise<EventListItem[]> {
	const base = (import.meta.env.PUBLIC_BACKEND_URL ?? '').replace(/\/$/, '');
	if (!base) {
		console.warn('[build] PUBLIC_BACKEND_URL kosong: halaman /events/<slug> tidak di-prerender.');
		return [];
	}

	const events: EventListItem[] = [];
	try {
		for (let page = 1; page <= MAX_PAGES; page++) {
			const res = await fetch(`${base}/api/events?per_page=${PER_PAGE}&page=${page}`, {
				headers: { Accept: 'application/json' },
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const body = (await res.json()) as EventListResponse;
			events.push(...body.data);
			if (page >= (body.meta?.last_page ?? 1)) break;
		}
	} catch (error) {
		console.warn(`[build] Gagal mengambil daftar event (${String(error)}): ${events.length} event di-prerender.`);
	}
	return events;
}
