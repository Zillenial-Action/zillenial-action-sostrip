import { describe, expect, it } from 'vitest';
import type { EventDetailAPI, EventListItem } from '../src/lib/api';
import { eventDurationDays, formatDateRange, groupAgendaByDay, mapListItemToEventDetail, mapToEventDetail } from '../src/lib/mappers';

// Intl memakai spasi tak-putus di "Rp 499.000"; samakan dulu supaya mudah dibandingkan.
const plain = (text: string) => text.replace(/\s/g, ' ');

const listItem = (overrides: Partial<EventListItem> = {}): EventListItem => ({
	id: 64,
	name: 'Saba Baduy',
	slug: 'saba-baduy',
	image: 'https://example.test/poster.png',
	harga: 499000,
	waktu_mulai: '2026-12-04T02:00:00+07:00',
	kota: 'Banten',
	mitra: 'Diferensia',
	status: true,
	sisa_tiket: 10,
	is_sold_out: false,
	...overrides,
});

const detail = (overrides: Partial<EventDetailAPI> = {}): EventDetailAPI => ({
	...listItem(),
	waktu_berakhir: '2026-12-06T19:00:00+07:00',
	deskripsi: '<p>Halo</p>',
	website: null,
	nama_tempat: 'Kp. Mualaf',
	alamat: 'Kanekes',
	direction_url: null,
	jumlah_tiket: 10,
	...overrides,
});

describe('formatDateRange', () => {
	it('menggabungkan hari dan tanggal dalam bulan yang sama', () => {
		expect(formatDateRange('2026-12-04T02:00:00+07:00', '2026-12-06T19:00:00+07:00')).toBe('Jumat–Minggu, 4–6 Desember 2026');
	});

	it('menulis kedua bulan bila rentangnya melewati akhir bulan', () => {
		expect(formatDateRange('2026-11-30T08:00:00+07:00', '2026-12-02T19:00:00+07:00')).toBe('Senin–Rabu, 30 Nov – 2 Des 2026');
	});

	it('memakai tanggal tunggal untuk event sehari atau tanpa tanggal selesai', () => {
		expect(formatDateRange('2026-12-04T08:00:00+07:00', '2026-12-04T19:00:00+07:00')).toBe('Jumat, 4 Desember 2026');
		expect(formatDateRange('2026-12-04T08:00:00+07:00', null)).toBe('Jumat, 4 Desember 2026');
	});

	it('menghitung tanggal dalam WIB, bukan zona waktu mesin', () => {
		// 18:30 UTC tanggal 3 = 01:30 WIB tanggal 4.
		expect(formatDateRange('2026-12-03T18:30:00Z', null)).toBe('Jumat, 4 Desember 2026');
	});
});

describe('eventDurationDays', () => {
	it('menghitung hari kalender, termasuk hari pertama', () => {
		expect(eventDurationDays('2026-12-04T02:00:00+07:00', '2026-12-06T19:00:00+07:00')).toBe(3);
		expect(eventDurationDays('2026-12-04T08:00:00+07:00', '2026-12-04T19:00:00+07:00')).toBe(1);
	});

	it('mengembalikan 1 bila tanggal selesai kosong, tidak valid, atau sebelum mulai', () => {
		expect(eventDurationDays('2026-12-04T08:00:00+07:00', null)).toBe(1);
		expect(eventDurationDays('2026-12-04T08:00:00+07:00', 'bukan tanggal')).toBe(1);
		expect(eventDurationDays('2026-12-04T08:00:00+07:00', '2026-12-01T08:00:00+07:00')).toBe(1);
	});
});

describe('groupAgendaByDay', () => {
	const item = (timeLabel: string, title = 'x') => ({ timeLabel, title, description: '' });

	it('memulai hari baru pada penanda "Hari … - jam" dan membuang penandanya dari label', () => {
		const days = groupAgendaByDay([item('Hari Pertama - 09.00'), item('11.00'), item('Hari Kedua - 07.00'), item('Hari ke-3: 05.00')]);
		expect(days.map((day) => [day.label, day.items.map((entry) => entry.timeLabel)])).toEqual([
			['Hari Pertama', ['09.00', '11.00']],
			['Hari Kedua', ['07.00']],
			['Hari ke-3', ['05.00']],
		]);
	});

	it('mengembalikan satu kelompok tanpa label bila tidak ada penanda', () => {
		const days = groupAgendaByDay([item('09.00'), item('Harian 10.00')]);
		expect(days).toHaveLength(1);
		expect(days[0].label).toBe('');
		expect(days[0].items).toHaveLength(2);
	});

	it('menaruh kegiatan sebelum penanda pertama di kelompok tanpa label', () => {
		const days = groupAgendaByDay([item('06.00'), item('Hari Kedua - 07.00')]);
		expect(days.map((day) => day.label)).toEqual(['', 'Hari Kedua']);
	});
});

describe('mapToEventDetail', () => {
	it('memetakan event yang masih tersedia', () => {
		const event = mapToEventDetail(detail());
		expect(event.status).toBe('Tersedia');
		expect(event.isSoldOut).toBe(false);
		expect(event.date).toBe('Jumat–Minggu, 4–6 Desember 2026');
		expect(event.location).toBe('Banten, Kanekes');
		expect(plain(event.tickets[0].priceLabel)).toBe('Rp 499.000');
		expect(event.tickets[0].priceRaw).toBe(499000);
		expect(event.stats).toEqual([
			{ label: 'Durasi', value: '3 hari' },
			{ label: 'Sisa tiket', value: '10' },
			{ label: 'Status', value: 'Tersedia' },
		]);
	});

	it('menandai Sold Out bila stok habis, event nonaktif, atau backend menyatakannya', () => {
		expect(mapToEventDetail(detail({ sisa_tiket: 0 })).isSoldOut).toBe(true);
		expect(mapToEventDetail(detail({ status: false })).isSoldOut).toBe(true);
		expect(mapToEventDetail(detail({ status: 'nonaktif' })).isSoldOut).toBe(true);
		expect(mapToEventDetail(detail({ is_sold_out: true })).status).toBe('Sold Out');
	});

	it('menulis "Gratis" untuk harga nol', () => {
		expect(mapToEventDetail(detail({ harga: 0 })).tickets[0].priceLabel).toBe('Gratis');
	});

	it('membuang baris agenda yang kosong', () => {
		const event = mapToEventDetail(detail({ agenda: [{ time_label: '09.00', title: 'Mulai' }, { time_label: '', title: null, description: '' }] }));
		expect(event.agenda).toEqual([{ timeLabel: '09.00', title: 'Mulai', description: '' }]);
	});
});

describe('mapListItemToEventDetail', () => {
	it('memakai thumbnail bila ada, dan poster penuh bila tidak', () => {
		expect(mapListItemToEventDetail(listItem({ image_thumb: 'https://example.test/t.png' })).thumb).toBe('https://example.test/t.png');
		expect(mapListItemToEventDetail(listItem({ image_thumb: null })).thumb).toBe('https://example.test/poster.png');
		expect(mapListItemToEventDetail(listItem({ image: null })).thumb).toBe('');
	});
});
