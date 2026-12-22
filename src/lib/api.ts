// API types matching prof backend responses

import type { UtmPayload } from './utm';

export interface EventListItem {
	id: number;
	name: string;
	slug: string;
	image: string | null;
	/** Versi kecil poster (lebar maks. 480px) untuk kartu; null bila backend belum membuatnya. */
	image_thumb?: string | null;
	harga: number;
	waktu_mulai: string;
	kota: string | null;
	mitra: string | null;
	status: boolean | number | string | null;
	sisa_tiket: number;
	is_sold_out?: boolean;
}

/**
 * Biaya layanan per metode pembayaran (diatur admin). percent = % dari subtotal setelah voucher (dibulatkan ke atas),
 * fixed = rupiah per tiket. Hanya untuk preview; total final dihitung ulang oleh backend.
 */
export interface ServiceFeeConfig {
	tipe: 'none' | 'percent' | 'fixed';
	nilai: number;
}

export interface EventDetailAPI extends EventListItem {
	waktu_berakhir: string | null;
	deskripsi: string | null;
	website: string | null;
	nama_tempat: string | null;
	alamat: string | null;
	direction_url: string | null;
	benefits?: string[];
	agenda?: Array<{
		time_label?: string | null;
		title?: string | null;
		description?: string | null;
	}>;
	jumlah_tiket: number;
	/** True bila peserta event mendapat baju; ukuran_baju berisi pilihan ukurannya. */
	ada_baju?: boolean;
	ukuran_baju?: string[];
}

export interface PaymentMethod {
	id: number;
	name: string;
	image: string | null;
	type: string;
	midtrans_payment_type?: PaymentChannel | null;
	biaya_layanan?: ServiceFeeConfig;
}

export interface EventListResponse {
	data: EventListItem[];
	/** total_event: jumlah seluruh event, saat `total` hanya menghitung hasil filter. */
	meta: { current_page: number; last_page: number; total: number; per_page: number; total_event?: number };
}

export interface VoucherValidateResponse {
	success: boolean;
	message: string;
	discount_per_ticket?: number;
	voucher_id?: number;
	voucher_name?: string;
	is_external?: boolean;
}

export interface CheckoutAttendee {
	name: string;
	email: string;
	telepon: string;
	jenis_kelamin: string;
	domisili: string;
	ukuran_baju?: string;
}

export interface CheckoutBody {
	event_slug: string;
	jumlah_tiket: number;
	payment_method_id: number;
	voucher_code?: string;
	pengunjung: CheckoutAttendee[];
	utm?: UtmPayload;
	/** Data pencocokan Meta (lib/pixel.ts getMetaIds) untuk Conversions API di backend. */
	meta?: { fbp?: string; fbc?: string; source_url: string };
}

export interface PaymentInstructions {
	bank?: string;
	va_number?: string;
	bill_key?: string;
	biller_code?: string;
	qr_url?: string;
	deeplink_url?: string;
	expiry_time?: string;
}

export type PaymentChannel = 'bank_transfer' | 'echannel' | 'gopay' | 'shopeepay' | 'qris';

export interface CheckoutResponse {
	success: boolean;
	order_id: string;
	access_token?: string;
	snap_token?: string;
	payment_channel?: PaymentChannel | null;
	payment_instructions?: PaymentInstructions | null;
	message?: string;
	code?: string;
}

export interface Customer {
	id: number;
	name: string;
	email: string;
	email_verified: boolean;
	has_google: boolean;
	initials: string;
}

export interface CustomerAuthResponse {
	message: string;
	token: string;
	data: Customer;
	/** Hanya dari login Google: true bila akunnya baru saja dibuat. */
	registered?: boolean;
}

export interface CustomerOrder {
	invoice: string;
	status: 'Pending' | 'Success' | 'Failed';
	total_pembayaran: number;
	jumlah_tiket: number;
	tanggal_register: string | null;
	event: {
		name: string;
		slug: string;
		waktu_mulai: string | null;
		nama_tempat: string | null;
	} | null;
	action: { type: 'view_ticket' | 'continue_payment'; url: string } | null;
}

export interface CustomerOrderResponse {
	data: CustomerOrder[];
	meta: { current_page: number; last_page: number; per_page: number; total: number };
}

export interface FundraiserCode {
	kode: string;
	kuota: number;
	digunakan: number;
	tiket_terjual: number;
	komisi_didapat: number;
	komisi_pending: number;
	share_url: string | null;
}

export interface FundraiserProgram {
	id: number;
	nilai_diskon: number;
	nilai_komisi: number;
	kuota_per_kode: number;
	tanggal_berakhir: string;
	is_open: boolean;
	event: {
		name: string;
		slug: string;
		waktu_mulai: string | null;
		harga: number;
		image: string | null;
	} | null;
	kode: FundraiserCode | null;
}

export interface FundraiserDashboardResponse {
	data: FundraiserProgram[];
	summary: { tiket_terjual: number; komisi_didapat: number; komisi_pending: number };
}

export interface TransaksiStatus {
	invoice: string;
	status_pembayaran: 'Pending' | 'Success' | 'Failed';
	subtotal?: number;
	biaya_layanan?: number;
	total_pembayaran: number;
	jumlah_tiket: number;
	payment_method_id?: number | null;
	/** Terisi bila metode pembayarannya sudah diganti: pesanan ini Failed dan dilanjutkan di pesanan lain. */
	pengganti?: { order_id: string; access_token: string } | null;
	/** True bila pesanan ini dibuat lewat ganti metode, bukan checkout baru. */
	hasil_ganti_metode?: boolean;
	payment_channel?: PaymentChannel | null;
	payment_instructions?: PaymentInstructions | null;
	event: {
		id: number;
		name: string;
		slug: string;
		waktu_mulai: string;
		nama_tempat: string | null;
		image: string | null;
	};
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
		public errors?: Record<string, string[]>,
	) {
		super(message);
	}
}

const base = () => (import.meta.env.PUBLIC_BACKEND_URL ?? '').replace(/\/$/, '');

// Sesi customer berupa Bearer token (bukan cookie), jadi tidak bersinggungan
// dengan session login admin di backend.
const TOKEN_KEY = 'za_customer_token';

export const customerToken = {
	get(): string {
		try {
			return localStorage.getItem(TOKEN_KEY) ?? '';
		} catch {
			return '';
		}
	},
	set(token: string) {
		try {
			localStorage.setItem(TOKEN_KEY, token);
		} catch {
			// Mode privat/penyimpanan diblokir: login hanya berlaku selama halaman terbuka.
		}
	},
	clear() {
		try {
			localStorage.removeItem(TOKEN_KEY);
		} catch {
			// abaikan
		}
	},
};

/** Header Authorization untuk request yang perlu tahu customer yang sedang login. */
export const customerAuthHeader = (): Record<string, string> => {
	const token = customerToken.get();
	return token ? { Authorization: `Bearer ${token}` } : {};
};

async function apiFetch<T>(path: string, options?: RequestInit, withCustomer = false): Promise<T> {
	const res = await fetch(`${base()}${path}`, {
		...options,
		headers: {
			Accept: 'application/json',
			...(withCustomer ? customerAuthHeader() : {}),
			...(options?.headers ?? {}),
		},
	});
	if (!res.ok) {
		const err = (await res.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string[]> };
		if (withCustomer && res.status === 401) customerToken.clear();
		throw new ApiError(res.status, err.message ?? 'Terjadi kesalahan.', err.errors);
	}
	return res.json() as Promise<T>;
}

const postJson = <T>(path: string, body: unknown, withCustomer = false) =>
	apiFetch<T>(path, {
		method: 'POST',
		body: JSON.stringify(body),
		headers: { 'Content-Type': 'application/json' },
	}, withCustomer);

/**
 * Hasil checkout dibedakan per penyebab karena tindak lanjutnya berbeda: pada `network` pesanan
 * pasti belum dibuat, sedangkan pada `invalid-response` (mis. halaman error proxy) pesanan bisa
 * saja sudah tercatat sehingga pembeli harus mengecek dulu sebelum mencoba lagi.
 */
export type CheckoutResult =
	| { kind: 'ok'; data: CheckoutResponse }
	| { kind: 'network' }
	| { kind: 'invalid-response'; status: number }
	/** `code` hanya ada bila penolakan punya tindak lanjut khusus: 'voucher_pending', 'in_progress', 'rate_limited'. */
	| { kind: 'rejected'; message: string; code?: string };

async function submitOrder(path: string, body: unknown): Promise<CheckoutResult> {
	let res: Response;
	try {
		res = await fetch(`${base()}${path}`, {
			method: 'POST',
			// Token customer opsional: pesanan tercatat di akun jika sedang login.
			headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...customerAuthHeader() },
			body: JSON.stringify(body),
		});
	} catch (error) {
		console.error('[checkout] request gagal terkirim / respons diblokir', error);
		return { kind: 'network' };
	}

	// Pesan bawaan pembatas permintaan berbahasa Inggris.
	if (res.status === 429) {
		return { kind: 'rejected', message: 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.', code: 'rate_limited' };
	}

	// Baca sebagai teks dulu supaya respons non-JSON tidak dilaporkan sebagai kesalahan jaringan.
	let data: Partial<CheckoutResponse>;
	try {
		const raw = await res.text();
		try {
			data = JSON.parse(raw) as Partial<CheckoutResponse>;
		} catch {
			console.error('[checkout] respons bukan JSON', { status: res.status, body: raw.slice(0, 2000) });
			return { kind: 'invalid-response', status: res.status };
		}
	} catch (error) {
		console.error('[checkout] gagal membaca respons', error);
		return { kind: 'invalid-response', status: res.status };
	}

	if (!res.ok || !data.success) {
		return { kind: 'rejected', message: data.message ?? 'Checkout gagal. Coba lagi.', code: data.code };
	}
	return { kind: 'ok', data: data as CheckoutResponse };
}

export const api = {
	events: {
		// beranda: hanya event yang dipilih admin untuk daftar Social Trip di beranda.
		list: (params?: { search?: string; page?: number; per_page?: number; beranda?: boolean }) => {
			const qs = new URLSearchParams();
			if (params?.search) qs.set('search', params.search);
			if (params?.page) qs.set('page', String(params.page));
			if (params?.per_page) qs.set('per_page', String(params.per_page));
			if (params?.beranda) qs.set('beranda', '1');
			const query = qs.toString();
			return apiFetch<EventListResponse>(`/api/events${query ? `?${query}` : ''}`);
		},
		show: (slug: string) => apiFetch<{ data: EventDetailAPI }>(`/api/events/${slug}`),
	},
	paymentMethods: {
		list: () => apiFetch<{ data: PaymentMethod[] }>('/api/payment-methods'),
	},
	voucher: {
		validate: (body: { code: string; event_id: number; jumlah_tiket?: number }) =>
			postJson<VoucherValidateResponse>('/api/voucher/validate', body),
	},
	checkout: {
		create: (body: CheckoutBody) => submitOrder('/api/checkout', body),
	},
	transaksi: {
		status: (invoice: string, token?: string) => {
			const query = token ? `?token=${encodeURIComponent(token)}` : '';
			return apiFetch<{ data: TransaksiStatus }>(`/api/transaksi/${encodeURIComponent(invoice)}${query}`);
		},
		/** Pesanan lama diganti pesanan baru dengan nomor dan token baru; permintaan ulang mengembalikan pengganti yang sama. */
		changePaymentMethod: (invoice: string, token: string, paymentMethodId: number) =>
			submitOrder(`/api/transaksi/${encodeURIComponent(invoice)}/payment-method`, { token, payment_method_id: paymentMethodId }),
	},
	auth: {
		register: (body: { name: string; email: string; password: string; password_confirmation: string }) =>
			postJson<CustomerAuthResponse>('/api/auth/register', body),
		login: (body: { email: string; password: string }) =>
			postJson<CustomerAuthResponse>('/api/auth/login', body),
		exchangeGoogleCode: (code: string) =>
			postJson<CustomerAuthResponse>('/api/auth/google/exchange', { code }),
		logout: () => postJson<{ message: string }>('/api/auth/logout', {}, true),
		me: () => apiFetch<{ data: Customer }>('/api/auth/me', undefined, true),
		orders: () => apiFetch<CustomerOrderResponse>('/api/account/orders', undefined, true),
	},
	fundraiser: {
		dashboard: () => apiFetch<FundraiserDashboardResponse>('/api/fundraiser', undefined, true),
		generateCode: (programId: number) =>
			postJson<{ message: string; data: FundraiserProgram }>(`/api/fundraiser/${programId}/kode`, {}, true),
	},
};
