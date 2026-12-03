// Batas waktu pembayaran. Satu-satunya sumbernya adalah `payment_instructions.expiry_time`
// dari backend (expiry asli Midtrans); bila kosong, halaman tidak menampilkan hitung mundur
// daripada menebak.

/**
 * Ubah `expiry_time` menjadi epoch ms. Midtrans mengirimnya dalam WIB tanpa offset
 * ("2026-11-29 15:30:00"), jadi offset +07:00 ditambahkan supaya pengunjung di zona waktu
 * lain (WITA, WIT, luar negeri) melihat sisa waktu yang sama.
 */
export function parseExpiry(expiry?: string | null): number | null {
	if (!expiry) return null;
	const iso = expiry.trim().replace(' ', 'T');
	const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso);
	const time = new Date(hasOffset ? iso : `${iso}+07:00`).getTime();
	return Number.isNaN(time) ? null : time;
}

/** Sisa waktu sebagai "JJ:MM:DD"; "00:00:00" bila sudah lewat. */
export function formatCountdown(remainingMs: number): string {
	const total = Math.max(0, Math.floor(remainingMs / 1000));
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}
