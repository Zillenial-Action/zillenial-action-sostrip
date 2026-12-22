// URL dan parameter halaman pembayaran (/payment, /payment/pending, /payment/failed,
// /payment/success). Token akses transaksi dibawa di hash supaya tidak masuk log server
// maupun header Referer.

const TOKEN_KEY = 'payment_access_token_';
const VOUCHER_ORDER_KEY = 'payment_voucher_order';

const storage = {
	get(key: string): string {
		try {
			return sessionStorage.getItem(key) ?? '';
		} catch {
			return '';
		}
	},
	set(key: string, value: string): void {
		try {
			sessionStorage.setItem(key, value);
		} catch {
			// Penyimpanan diblokir: token hanya berlaku selama URL-nya masih membawa hash.
		}
	},
};

/** URL halaman pembayaran untuk satu pesanan, mis. paymentUrl('/payment/failed', invoice, token). */
export function paymentUrl(path: string, orderId: string, accessToken = ''): string {
	const params = new URLSearchParams({ order_id: orderId });
	const hash = accessToken ? `#token=${encodeURIComponent(accessToken)}` : '';
	return `${path}?${params.toString()}${hash}`;
}

/** Halaman sukses tidak butuh token di URL: ia membacanya dari sessionStorage. */
export const successUrl = (orderId: string): string => `/payment/success?order_id=${encodeURIComponent(orderId)}`;

export interface PaymentParams {
	orderId: string;
	accessToken: string;
}

/**
 * Baca nomor pesanan dan token akses dari URL. Token dari hash (atau query string pada tautan
 * lama) disimpan ke sessionStorage supaya tetap ada saat berpindah antar halaman pembayaran.
 */
export function readPaymentParams(location: Pick<Location, 'search' | 'hash'> = window.location): PaymentParams {
	const query = new URLSearchParams(location.search);
	const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
	const orderId = query.get('order_id')?.trim() ?? '';
	if (!orderId) return { orderId: '', accessToken: '' };

	const fromUrl = hash.get('token')?.trim() || query.get('token')?.trim() || '';
	if (fromUrl) storage.set(TOKEN_KEY + orderId, fromUrl);

	return { orderId, accessToken: fromUrl || storage.get(TOKEN_KEY + orderId) };
}

/** Backend menolak voucher yang dipakai ulang berdasarkan event, kode, dan email pemesan. */
export interface VoucherUse {
	eventSlug: string;
	voucherCode: string;
	email: string;
}

const voucherKey = (use: VoucherUse): string => [use.eventSlug, use.voucherCode, use.email].map((part) => part.trim().toLowerCase()).join('|');

interface VoucherOrder extends PaymentParams {
	use: string;
}

function readVoucherOrder(): VoucherOrder | null {
	try {
		const order = JSON.parse(storage.get(VOUCHER_ORDER_KEY)) as Partial<VoucherOrder> | null;
		return order?.orderId && order.accessToken && order.use ? (order as VoucherOrder) : null;
	} catch {
		return null;
	}
}

/** Ingat pesanan bervoucher di tab ini, supaya pembeli yang mencoba voucher itu lagi bisa diarahkan ke sana. */
export function rememberVoucherOrder(order: PaymentParams, use: VoucherUse): void {
	storage.set(VOUCHER_ORDER_KEY, JSON.stringify({ ...order, use: voucherKey(use) }));
}

/** URL halaman bayar pesanan yang memegang voucher ini; kosong bila tidak dibuat di tab ini. */
export function voucherOrderUrl(use: VoucherUse): string {
	const order = readVoucherOrder();
	return order?.use === voucherKey(use) ? paymentUrl('/payment', order.orderId, order.accessToken) : '';
}

/** URL pesanan pengganti setelah metode pembayaran diganti. Pesanan lama yang diingat ikut dialihkan. */
export function replacementUrl(oldOrderId: string, replacement: PaymentParams): string {
	const remembered = readVoucherOrder();
	if (remembered?.orderId === oldOrderId) {
		storage.set(VOUCHER_ORDER_KEY, JSON.stringify({ ...remembered, ...replacement }));
	}
	return paymentUrl('/payment', replacement.orderId, replacement.accessToken);
}

/** Halaman tujuan setelah status pesanan final. */
export function resultUrl(order: PaymentParams, status: 'Success' | 'Failed', replacement?: { order_id: string; access_token: string } | null): string {
	if (status === 'Success') return successUrl(order.orderId);
	return replacement
		? replacementUrl(order.orderId, { orderId: replacement.order_id, accessToken: replacement.access_token })
		: paymentUrl('/payment/failed', order.orderId, order.accessToken);
}
