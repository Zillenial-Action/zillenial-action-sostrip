// Polling status pembayaran. Status di backend diubah oleh webhook Midtrans; halaman hanya
// menanyakannya berkala dengan jeda yang makin panjang.

export type PaymentStatus = 'Pending' | 'Success' | 'Failed';

export interface StatusPollOptions {
	fetchStatus: () => Promise<PaymentStatus>;
	/** Dipanggil sekali saat status final; polling berhenti setelahnya. */
	onSettled: (status: 'Success' | 'Failed') => void;
	/** Batas waktu pembayaran (epoch ms) atau null bila tidak diketahui. */
	getDeadline?: () => number | null;
	/** True bila tab sedang tidak terlihat: permintaan dilewati, dicek lagi nanti. */
	isHidden?: () => boolean;
	now?: () => number;
	intervals?: number[];
	/**
	 * Polling masih berjalan selama ini setelah batas waktu. Backend menunggu masa tenggang
	 * sebelum menandai Gagal, jadi pembayaran menit terakhir masih bisa terdeteksi.
	 */
	afterDeadlineMs?: number;
}

export const DEFAULT_POLL_INTERVALS = [5000, 10000, 20000, 40000, 60000];
export const DEFAULT_AFTER_DEADLINE_MS = 30 * 60 * 1000;

/** Mulai polling; kembalikan fungsi untuk menghentikannya. */
export function startStatusPolling(options: StatusPollOptions): () => void {
	const intervals = options.intervals ?? DEFAULT_POLL_INTERVALS;
	const afterDeadlineMs = options.afterDeadlineMs ?? DEFAULT_AFTER_DEADLINE_MS;
	const now = options.now ?? Date.now;
	let attempt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;

	const schedule = () => {
		if (stopped) return;
		const deadline = options.getDeadline?.() ?? null;
		if (deadline !== null && now() > deadline + afterDeadlineMs) return;

		const delay = intervals[Math.min(attempt, intervals.length - 1)];
		timer = setTimeout(async () => {
			if (stopped) return;
			if (options.isHidden?.()) {
				schedule();
				return;
			}
			attempt++;
			try {
				const status = await options.fetchStatus();
				if (stopped) return;
				if (status === 'Success' || status === 'Failed') {
					stopped = true;
					options.onSettled(status);
					return;
				}
			} catch {
				// Gangguan sesaat: coba lagi pada jadwal berikutnya.
			}
			schedule();
		}, delay);
	};

	schedule();

	return () => {
		stopped = true;
		clearTimeout(timer);
	};
}
