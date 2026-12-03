// URL dan parameter halaman pembayaran (/payment, /payment/pending, /payment/failed,
// /payment/success). Token akses transaksi dibawa di hash supaya tidak masuk log server
// maupun header Referer.

const TOKEN_KEY = 'payment_access_token_';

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
