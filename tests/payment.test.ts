import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatCountdown, parseExpiry } from '../src/lib/paymentDeadline';
import { channelLabel, hasUsableInstructions, howToFor, parseStep } from '../src/lib/payment/instructions';
import { startStatusPolling, type PaymentStatus } from '../src/lib/payment/statusPoll';
import { paymentUrl, readPaymentParams, successUrl } from '../src/lib/payment/urls';

describe('parseExpiry', () => {
	it('membaca waktu tanpa offset sebagai WIB', () => {
		expect(new Date(parseExpiry('2026-11-29 15:30:00')!).toISOString()).toBe('2026-11-29T08:30:00.000Z');
	});

	it('menghormati offset yang sudah ada', () => {
		expect(parseExpiry('2026-11-29T15:30:00+07:00')).toBe(parseExpiry('2026-11-29 15:30:00'));
		expect(new Date(parseExpiry('2026-11-29T08:30:00Z')!).toISOString()).toBe('2026-11-29T08:30:00.000Z');
	});

	it('mengembalikan null untuk nilai kosong atau tidak valid', () => {
		expect(parseExpiry('')).toBeNull();
		expect(parseExpiry(null)).toBeNull();
		expect(parseExpiry(undefined)).toBeNull();
		expect(parseExpiry('besok')).toBeNull();
	});
});

describe('formatCountdown', () => {
	it('memformat sisa waktu sebagai JJ:MM:DD', () => {
		expect(formatCountdown(3725000)).toBe('01:02:05');
		expect(formatCountdown(15 * 60 * 1000)).toBe('00:15:00');
	});

	it('tidak pernah negatif', () => {
		expect(formatCountdown(-5000)).toBe('00:00:00');
	});
});

describe('instruksi pembayaran', () => {
	it('memakai biller_code dari API untuk Mandiri Bill Payment', () => {
		const groups = howToFor('echannel', { bill_key: '123456789012', biller_code: '70012' });
		expect(groups.map((group) => group.label)).toEqual(['ATM Mandiri', 'Livin by Mandiri']);
		const text = groups.flatMap((group) => group.steps).join(' ');
		expect(text).toContain('kode perusahaan **70012**');
		expect(text).not.toContain('88908');
	});

	it('tidak menyisipkan teks bebas ke kode perusahaan', () => {
		const text = howToFor('echannel', { bill_key: '1', biller_code: '70**012<b>' }).flatMap((group) => group.steps).join(' ');
		expect(text).toContain('kode perusahaan **70012**');
	});

	it('memilih panduan VA berdasarkan bank', () => {
		expect(howToFor('bank_transfer', { bank: 'bca', va_number: '1' })[0].label).toBe('ATM BCA');
		expect(howToFor('bank_transfer', { bank: 'bank-lain', va_number: '1' })).toEqual([]);
		expect(howToFor('gopay')[0].label).toBe('Cara bayar GoPay');
		expect(howToFor('qris')).toEqual([]);
	});

	it('menamai metode untuk ringkasan pesanan', () => {
		expect(channelLabel('bank_transfer', { bank: 'bni' })).toBe('BNI Virtual Account');
		expect(channelLabel('echannel')).toBe('Mandiri Bill Payment');
		expect(channelLabel('qris')).toBe('QRIS');
		expect(channelLabel(null)).toBe('Kartu Kredit / Debit');
	});

	it('menolak instruksi yang datanya belum lengkap', () => {
		expect(hasUsableInstructions('bank_transfer', { bank: 'bca' })).toBe(false);
		expect(hasUsableInstructions('bank_transfer', { bank: 'bca', va_number: '123' })).toBe(true);
		expect(hasUsableInstructions('echannel', { bill_key: '123' })).toBe(false);
		expect(hasUsableInstructions('echannel', { bill_key: '123', biller_code: '70012' })).toBe(true);
		expect(hasUsableInstructions('qris', {})).toBe(false);
		expect(hasUsableInstructions('gopay', { qr_url: 'https://example.test/qr' })).toBe(true);
		expect(hasUsableInstructions(null, {})).toBe(true);
	});

	it('memecah langkah menjadi bagian biasa dan tebal', () => {
		expect(parseStep('Pilih **Bayar** → **Multipayment**.')).toEqual([
			{ text: 'Pilih ', bold: false },
			{ text: 'Bayar', bold: true },
			{ text: ' → ', bold: false },
			{ text: 'Multipayment', bold: true },
			{ text: '.', bold: false },
		]);
		expect(parseStep('Tanpa penanda.')).toEqual([{ text: 'Tanpa penanda.', bold: false }]);
	});
});

describe('URL pembayaran', () => {
	it('menaruh token di hash, bukan query string', () => {
		expect(paymentUrl('/payment', 'INV 1', 'a/b')).toBe('/payment?order_id=INV+1#token=a%2Fb');
		expect(paymentUrl('/payment/failed', 'INV1')).toBe('/payment/failed?order_id=INV1');
		expect(successUrl('INV 1')).toBe('/payment/success?order_id=INV%201');
	});

	it('membaca nomor pesanan dan token dari URL', () => {
		expect(readPaymentParams({ search: '?order_id=INV1', hash: '#token=abc' })).toEqual({ orderId: 'INV1', accessToken: 'abc' });
		// Tautan lama membawa token di query string.
		expect(readPaymentParams({ search: '?order_id=INV1&token=lama', hash: '' })).toEqual({ orderId: 'INV1', accessToken: 'lama' });
		expect(readPaymentParams({ search: '', hash: '#token=abc' })).toEqual({ orderId: '', accessToken: '' });
	});
});

describe('startStatusPolling', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('berhenti dan melapor saat status final', async () => {
		const statuses: PaymentStatus[] = ['Pending', 'Pending', 'Success'];
		const fetchStatus = vi.fn(async () => statuses.shift() ?? 'Success');
		const onSettled = vi.fn();
		startStatusPolling({ fetchStatus, onSettled, intervals: [1000] });

		await vi.advanceTimersByTimeAsync(3000);
		expect(fetchStatus).toHaveBeenCalledTimes(3);
		expect(onSettled).toHaveBeenCalledExactlyOnceWith('Success');

		await vi.advanceTimersByTimeAsync(5000);
		expect(fetchStatus).toHaveBeenCalledTimes(3);
	});

	it('tetap mencoba setelah permintaan gagal', async () => {
		const fetchStatus = vi.fn<() => Promise<PaymentStatus>>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValue('Failed');
		const onSettled = vi.fn();
		startStatusPolling({ fetchStatus, onSettled, intervals: [1000] });

		await vi.advanceTimersByTimeAsync(2000);
		expect(onSettled).toHaveBeenCalledExactlyOnceWith('Failed');
	});

	it('melewati permintaan selama tab tersembunyi', async () => {
		let hidden = true;
		const fetchStatus = vi.fn(async (): Promise<PaymentStatus> => 'Pending');
		const stop = startStatusPolling({ fetchStatus, onSettled: vi.fn(), intervals: [1000], isHidden: () => hidden });

		await vi.advanceTimersByTimeAsync(3000);
		expect(fetchStatus).not.toHaveBeenCalled();

		hidden = false;
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetchStatus).toHaveBeenCalledTimes(1);
		stop();
	});

	it('berhenti setelah masa tenggang sesudah batas waktu lewat', async () => {
		const start = Date.now();
		const fetchStatus = vi.fn(async (): Promise<PaymentStatus> => 'Pending');
		startStatusPolling({ fetchStatus, onSettled: vi.fn(), intervals: [1000], getDeadline: () => start + 2000, afterDeadlineMs: 3000 });

		await vi.advanceTimersByTimeAsync(20000);
		// Jadwal terakhir dibuat saat t=5000 (masih dalam tenggang) dan berjalan pada t=6000.
		expect(fetchStatus).toHaveBeenCalledTimes(6);
	});

	it('bisa dihentikan dari luar', async () => {
		const fetchStatus = vi.fn(async (): Promise<PaymentStatus> => 'Pending');
		const stop = startStatusPolling({ fetchStatus, onSettled: vi.fn(), intervals: [1000] });
		await vi.advanceTimersByTimeAsync(1000);
		stop();
		await vi.advanceTimersByTimeAsync(5000);
		expect(fetchStatus).toHaveBeenCalledTimes(1);
	});
});
