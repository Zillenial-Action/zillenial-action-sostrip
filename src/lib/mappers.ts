import type { EventDetailAPI, EventListItem } from './api';
import type { EventDetail } from '../data/events';
import { formatRupiah } from './format';

// Semua tanggal event ditampilkan dalam WIB, apa pun zona waktu perangkat pengunjung.
const TIME_ZONE = 'Asia/Jakarta';

function formatDate(iso: string): string {
	return new Date(iso).toLocaleDateString('id-ID', {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: TIME_ZONE,
	});
}

/** Tanggal kalender (WIB) sebagai bagian-bagian terpisah, untuk membandingkan dua tanggal. */
function dateParts(iso: string): { day: number; month: number; year: number } | null {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return null;
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
		.formatToParts(date);
	const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
	return { day: get('day'), month: get('month'), year: get('year') };
}

/** Lama event dalam hari kalender (WIB); 1 bila tanggal selesai kosong atau tidak valid. */
export function eventDurationDays(startIso: string, endIso?: string | null): number {
	const start = dateParts(startIso);
	const end = endIso ? dateParts(endIso) : null;
	if (!start || !end) return 1;
	const diff = (Date.UTC(end.year, end.month - 1, end.day) - Date.UTC(start.year, start.month - 1, start.day)) / 86_400_000;
	return diff > 0 ? Math.round(diff) + 1 : 1;
}

/**
 * Rentang tanggal event, mis. "Jumat–Minggu, 4–6 Desember 2026". Event sehari (atau tanpa
 * tanggal selesai) memakai format tanggal tunggal.
 */
export function formatDateRange(startIso: string, endIso?: string | null): string {
	const start = dateParts(startIso);
	const end = endIso ? dateParts(endIso) : null;
	if (!start || !end || eventDurationDays(startIso, endIso) === 1) return formatDate(startIso);

	const fmt = (iso: string, options: Intl.DateTimeFormatOptions) =>
		new Date(iso).toLocaleDateString('id-ID', { ...options, timeZone: TIME_ZONE });
	const weekdays = `${fmt(startIso, { weekday: 'long' })}–${fmt(endIso!, { weekday: 'long' })}`;

	if (start.year === end.year && start.month === end.month) {
		return `${weekdays}, ${start.day}–${end.day} ${fmt(startIso, { month: 'long', year: 'numeric' })}`;
	}
	if (start.year === end.year) {
		return `${weekdays}, ${fmt(startIso, { day: 'numeric', month: 'short' })} – ${fmt(endIso!, { day: 'numeric', month: 'short', year: 'numeric' })}`;
	}
	return `${fmt(startIso, { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmt(endIso!, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export interface AgendaDay {
	/** Mis. "Hari Pertama"; kosong bila agenda tidak dibagi per hari. */
	label: string;
	items: EventDetail['agenda'];
}

// Admin menandai awal hari di label waktu, mis. "Hari Kedua - 07.00".
const DAY_MARKER = /^(hari\s+(?:ke[-\s]?)?[\p{L}\d]+)\s*[-–—:]\s*(.*)$/iu;

/** Kelompokkan agenda per hari berdasarkan penanda "Hari … - jam" di label waktunya. */
export function groupAgendaByDay(agenda: EventDetail['agenda']): AgendaDay[] {
	const days: AgendaDay[] = [];
	agenda.forEach((item) => {
		const marker = item.timeLabel.trim().match(DAY_MARKER);
		if (marker) {
			days.push({ label: marker[1].trim(), items: [{ ...item, timeLabel: marker[2].trim() }] });
			return;
		}
		if (!days.length) days.push({ label: '', items: [] });
		days[days.length - 1].items.push(item);
	});
	return days;
}

function isActiveStatus(status: EventListItem['status']): boolean {
	if (typeof status === 'string') {
		const normalized = status.trim().toLowerCase();
		if (!normalized) return false;
		return !['0', 'n', 'no', 'false', 'nonaktif', 'inactive', 'tutup', 'closed'].includes(normalized);
	}

	return Boolean(status);
}

function isSoldOut(item: EventListItem): boolean {
	return Boolean(item.is_sold_out) || !isActiveStatus(item.status) || item.sisa_tiket <= 0;
}

function deriveStatus(item: EventListItem): string {
	if (isSoldOut(item)) return 'Sold Out';
	return 'Tersedia';
}

export function mapToEventDetail(api: EventDetailAPI): EventDetail {
	const status = deriveStatus(api);
	const soldOut = isSoldOut(api);

	return {
		slug: api.slug,
		title: api.name,
		date: api.waktu_mulai ? formatDateRange(api.waktu_mulai, api.waktu_berakhir) : 'Tanggal menyusul',
		location: [api.kota, api.alamat].filter(Boolean).join(', ') || 'Lokasi menyusul',
		venue: api.nama_tempat || 'Lokasi menyusul',
		directionUrl: api.direction_url ?? '',
		category: api.mitra || 'Event',
		status,
		isSoldOut: soldOut,
		image: api.image ?? '',
		thumb: api.image_thumb ?? api.image ?? '',
		imageAlt: `Banner event ${api.name}`,
		summary: api.deskripsi ?? '',
		impactNote: '',
		// Tanggal dan lokasi sudah tampil di atasnya; chip ini berisi info yang belum ada.
		stats: [
			{ label: 'Durasi', value: api.waktu_mulai ? `${eventDurationDays(api.waktu_mulai, api.waktu_berakhir)} hari` : 'Menyusul' },
			{ label: 'Sisa tiket', value: soldOut ? 'Habis' : String(api.sisa_tiket) },
			{ label: 'Status', value: status },
		],
		highlights: (api.benefits ?? []).filter(Boolean),
		tickets: [
			{
				name: 'Tiket Event',
				priceLabel: api.harga > 0 ? formatRupiah(api.harga) : 'Gratis',
				priceRaw: api.harga,
				description: soldOut ? 'Tiket habis' : `${api.sisa_tiket} tiket tersisa`,
				status,
			},
		],
		agenda: (api.agenda ?? [])
			.map((item) => ({
				timeLabel: item.time_label ?? '',
				title: item.title ?? '',
				description: item.description ?? '',
			}))
			.filter((item) => item.timeLabel || item.title || item.description),
		notes: soldOut ? ['Event ini sudah Sold Out.'] : [],
	};
}

export function mapListItemToEventDetail(api: EventListItem): EventDetail {
	const status = deriveStatus(api);
	const soldOut = isSoldOut(api);
	return {
		slug: api.slug,
		title: api.name,
		date: api.waktu_mulai ? formatDate(api.waktu_mulai) : 'Tanggal menyusul',
		location: api.kota ?? 'Lokasi menyusul',
		venue: '',
		directionUrl: '',
		category: api.mitra ?? 'Event',
		status,
		isSoldOut: soldOut,
		image: api.image ?? '',
		thumb: api.image_thumb ?? api.image ?? '',
		imageAlt: `Banner event ${api.name}`,
		summary: '',
		impactNote: '',
		stats: [],
		highlights: [],
		tickets: [
			{
				name: 'Tiket Event',
				priceLabel: api.harga > 0 ? formatRupiah(api.harga) : 'Gratis',
				priceRaw: api.harga,
				description: soldOut ? 'Tiket habis' : `${api.sisa_tiket} tiket tersisa`,
				status,
			},
		],
		agenda: [],
		notes: [],
	};
}
