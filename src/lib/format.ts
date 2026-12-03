// Format tampilan yang dipakai lintas halaman.

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

/** "Rp 499.000" (tanpa desimal). */
export const formatRupiah = (amount: number): string => rupiah.format(amount);

const mediumDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });

/** "17 Nov 2026" dalam WIB; `fallback` bila nilainya kosong atau bukan tanggal. */
export const formatDateMedium = (value: string | null | undefined, fallback = 'Tanggal belum tersedia'): string => {
	if (!value) return fallback;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? fallback : mediumDate.format(date);
};
