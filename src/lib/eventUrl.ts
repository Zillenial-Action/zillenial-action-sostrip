// Alamat halaman event.
//
// Alamat kanonik adalah /events/<slug>, yang di-prerender saat build supaya punya judul, poster,
// dan deskripsi untuk preview tautan. Event yang dibuat setelah build terakhir belum punya
// halaman itu; halaman 404 mengalihkannya ke /events/detail?slug=<slug>, yang memuat data
// sepenuhnya di browser.

const RESERVED = new Set(['detail']);

/** True bila teks ini bisa menjadi satu segmen path yang aman dan tidak bentrok dengan halaman lain. */
export const isEventSlug = (value: string): boolean => /^[a-z0-9][a-z0-9-]*$/i.test(value) && !RESERVED.has(value.toLowerCase());

/** Alamat kanonik sebuah event. */
export const eventUrl = (slug: string): string => `/events/${encodeURIComponent(slug)}`;

/** Alamat cadangan yang selalu bisa dibuka, termasuk untuk event yang belum di-prerender. */
export const eventFallbackUrl = (slug: string): string => `/events/detail?slug=${encodeURIComponent(slug)}`;

/** Slug event dari path seperti "/events/saba-baduy" atau "/events/saba-baduy/"; null bila bukan. */
export function slugFromEventPath(pathname: string): string | null {
	const match = pathname.match(/^\/events\/([^/]+)\/?$/);
	if (!match) return null;
	let slug: string;
	try {
		slug = decodeURIComponent(match[1]);
	} catch {
		return null;
	}
	return isEventSlug(slug) ? slug : null;
}

/**
 * Slug event halaman ini: dari atribut `data-event-slug` (halaman prerender), dari path, atau
 * dari `?slug=` (halaman cadangan).
 */
export function currentEventSlug(): string {
	const fromPage = document.querySelector<HTMLElement>('[data-event-slug]')?.dataset.eventSlug;
	if (fromPage) return fromPage;
	return slugFromEventPath(window.location.pathname) ?? new URLSearchParams(window.location.search).get('slug') ?? '';
}
