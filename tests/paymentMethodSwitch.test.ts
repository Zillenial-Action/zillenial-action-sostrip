import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type PaymentMethod } from '../src/lib/api';
import { groupPaymentMethod, switchableMethods } from '../src/lib/payment/methodList';
import { rememberVoucherOrder, replacementUrl, resultUrl, voucherOrderUrl } from '../src/lib/payment/urls';
import { switchOutcome } from '../src/scripts/payment-method-switch';

const method = (id: number, name: string, channel: PaymentMethod['midtrans_payment_type'] = null): PaymentMethod =>
	({ id, name, image: null, type: 'midtrans', midtrans_payment_type: channel });

describe('daftar metode pembayaran', () => {
	it('mengelompokkan berdasarkan kanal, lalu nama', () => {
		expect(groupPaymentMethod(method(1, 'BNI', 'bank_transfer'))).toBe('va');
		expect(groupPaymentMethod(method(2, 'Mandiri', 'echannel'))).toBe('va');
		expect(groupPaymentMethod(method(3, 'GoPay', 'gopay'))).toBe('ewallet');
		expect(groupPaymentMethod(method(4, 'Semua bank', 'qris'))).toBe('qris');
		expect(groupPaymentMethod(method(5, 'Kartu Kredit'))).toBe('card');
		expect(groupPaymentMethod(method(6, 'Lainnya'))).toBe('other');
	});

	it('hanya menawarkan pengganti yang berbeda dan bisa dipakai', () => {
		const methods = [method(1, 'BNI', 'bank_transfer'), method(2, 'QRIS', 'qris'), method(3, 'Snap')];
		expect(switchableMethods(methods, 1).map((m) => m.id)).toEqual([2]);
		expect(switchableMethods(methods, undefined).map((m) => m.id)).toEqual([1, 2]);
	});
});

describe('pesanan terakhir', () => {
	beforeEach(() => {
		const data = new Map<string, string>();
		vi.stubGlobal('sessionStorage', {
			getItem: (key: string) => data.get(key) ?? null,
			setItem: (key: string, value: string) => data.set(key, value),
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	const use = { eventSlug: 'social-trip', voucherCode: 'SOCIALTRIP', email: 'budi@gmail.com' };
	const order = { orderId: 'INV 1', accessToken: 'tok' };

	it('hanya ditawarkan untuk event, voucher, dan email yang sama', () => {
		expect(voucherOrderUrl(use)).toBe('');
		rememberVoucherOrder(order, use);
		expect(voucherOrderUrl({ ...use, voucherCode: ' socialtrip', email: 'Budi@gmail.com' })).toBe('/payment?order_id=INV+1#token=tok');
		expect(voucherOrderUrl({ ...use, eventSlug: 'event-lain' })).toBe('');
		expect(voucherOrderUrl({ ...use, voucherCode: 'LAIN' })).toBe('');
		expect(voucherOrderUrl({ ...use, email: 'ani@gmail.com' })).toBe('');
	});

	it('mengikuti pesanan pengganti, dan hanya untuk pesanan yang diganti', () => {
		rememberVoucherOrder(order, use);
		replacementUrl('INV-LAIN', { orderId: 'INV-9', accessToken: 't9' });
		expect(voucherOrderUrl(use)).toContain('INV+1');

		expect(replacementUrl('INV 1', { orderId: 'INV-2', accessToken: 't2' })).toBe('/payment?order_id=INV-2#token=t2');
		expect(voucherOrderUrl(use)).toBe('/payment?order_id=INV-2#token=t2');
	});

	it('tidak rusak bila penyimpanan diblokir atau isinya tidak valid', () => {
		for (const raw of ['{rusak', 'null', '{}']) {
			sessionStorage.setItem('payment_voucher_order', raw);
			expect(voucherOrderUrl(use)).toBe('');
		}
		vi.stubGlobal('sessionStorage', undefined);
		expect(voucherOrderUrl(use)).toBe('');
	});

	it('membawa pesanan yang sudah diganti ke penggantinya, bukan ke halaman gagal', () => {
		expect(resultUrl(order, 'Failed', { order_id: 'INV-2', access_token: 't2' })).toBe('/payment?order_id=INV-2#token=t2');
		expect(resultUrl(order, 'Failed', null)).toBe('/payment/failed?order_id=INV+1#token=tok');
		expect(resultUrl(order, 'Failed')).toBe('/payment/failed?order_id=INV+1#token=tok');
		expect(resultUrl(order, 'Success')).toBe('/payment/success?order_id=INV%201');
	});
});

describe('hasil ganti metode', () => {
	const ok = { success: true, order_id: 'INV-2', access_token: 't2' };

	it('hanya menutup modal bila pasti tidak terganti', () => {
		expect(switchOutcome({ kind: 'ok', data: ok })).toEqual({ kind: 'replaced', orderId: 'INV-2', accessToken: 't2' });
		expect(switchOutcome({ kind: 'rejected', message: 'Sudah dibayar.' })).toEqual({ kind: 'refused', message: 'Sudah dibayar.' });
		expect(switchOutcome({ kind: 'rejected', message: 'Diproses.', code: 'in_progress' }).kind).toBe('retry');
		expect(switchOutcome({ kind: 'rejected', message: 'Tunggu.', code: 'rate_limited' }).kind).toBe('retry');
		expect(switchOutcome({ kind: 'network' }).kind).toBe('retry');
		expect(switchOutcome({ kind: 'invalid-response', status: 502 }).kind).toBe('retry');
		expect(switchOutcome({ kind: 'ok', data: { ...ok, access_token: undefined } }).kind).toBe('retry');
	});
});

describe('api.transaksi.changePaymentMethod', () => {
	afterEach(() => vi.unstubAllGlobals());

	const respond = (status: number, body: unknown) => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
		vi.stubGlobal('fetch', fetchMock);
		return fetchMock;
	};

	it('mengirim token di body, bukan di URL', async () => {
		const fetchMock = respond(200, { success: true, order_id: 'INV-2', access_token: 'baru' });
		const result = await api.transaksi.changePaymentMethod('INV-1', 'rahasia', 7);

		expect(result).toMatchObject({ kind: 'ok', data: { order_id: 'INV-2' } });
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toMatch(/\/api\/transaksi\/INV-1\/payment-method$/);
		expect(JSON.parse(init.body)).toEqual({ token: 'rahasia', payment_method_id: 7 });
	});

	it('meneruskan pesan dan kode penolakan', async () => {
		respond(409, { success: false, message: 'Sudah dibayar.', code: 'x' });
		expect(await api.transaksi.changePaymentMethod('INV-1', 't', 7)).toEqual({ kind: 'rejected', message: 'Sudah dibayar.', code: 'x' });
	});

	it('mengganti pesan pembatas permintaan dengan bahasa Indonesia', async () => {
		respond(429, { message: 'Too Many Attempts.' });
		expect(await api.transaksi.changePaymentMethod('INV-1', 't', 7)).toMatchObject({ kind: 'rejected', code: 'rate_limited', message: expect.stringContaining('Terlalu banyak') });
	});
});
