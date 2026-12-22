// Modal "Ganti metode pembayaran" di halaman /payment. Backend membuat pesanan pengganti (nomor
// dan token baru) dengan peserta dan voucher yang sama. Markup: components/checkout/PaymentMethodSwitch.astro.

import { api, type CheckoutResult, type TransaksiStatus } from '../lib/api';
import { renderLoadError } from '../lib/csr';
import { byId, setBusy, setIdle, setText, toggleHidden } from '../lib/dom';
import { formatRupiah } from '../lib/format';
import { createModal } from '../lib/modal';
import { renderPaymentMethods, switchableMethods } from '../lib/payment/methodList';
import { replacementUrl } from '../lib/payment/urls';
import { calculateServiceFee, readServiceFee } from '../lib/serviceFee';

const SUBMIT_IDLE = { label: 'Pakai Metode Ini' } as const;

export interface MethodSwitchOptions {
	orderId: string;
	accessToken: string;
	order: TransaksiStatus;
	/** Hentikan pemantauan status selama permintaan berjalan, supaya halaman tidak berpindah di tengahnya. */
	pausePolling: () => void;
	resumePolling: () => void;
}

export type SwitchOutcome =
	| { kind: 'replaced'; orderId: string; accessToken: string }
	/** Pasti tidak terganti: modal ditutup. */
	| { kind: 'refused'; message: string }
	/** Belum pasti atau bisa dicoba lagi: modal tetap terbuka. */
	| { kind: 'retry'; message: string };

export function switchOutcome(result: CheckoutResult): SwitchOutcome {
	if (result.kind === 'ok' && result.data.order_id && result.data.access_token) {
		return { kind: 'replaced', orderId: result.data.order_id, accessToken: result.data.access_token };
	}
	if (result.kind === 'rejected') {
		const retry = result.code === 'in_progress' || result.code === 'rate_limited';
		return { kind: retry ? 'retry' : 'refused', message: result.message };
	}
	return {
		kind: 'retry',
		message: 'Koneksi terputus sebelum selesai. Kalau metodenya sudah terganti, halaman ini berpindah sendiri. Kalau belum, coba lagi.',
	};
}

/** Pasang tombol dan modalnya; kembalikan fungsi untuk menutup keduanya saat batas waktu habis. */
export function setupMethodSwitch(options: MethodSwitchOptions): () => void {
	const { orderId, accessToken, order } = options;
	const modalEl = byId('switch-method-modal');
	const list = byId('switch-method-list');
	const submit = byId<HTMLButtonElement>('switch-method-submit');
	const closeButton = byId<HTMLButtonElement>('switch-method-close');
	// Tanpa token, backend tidak bisa memastikan pemilik pesanan.
	if (!modalEl || !list || !submit || !closeButton || !accessToken) return () => {};

	const skeleton = Array.from(list.children);
	let methods: 'none' | 'loading' | 'ready' = 'none';
	let busy = false;
	let expired = false;

	const radios = () => Array.from(list.querySelectorAll<HTMLInputElement>('[data-pm-radio]'));
	const selected = () => radios().find((radio) => radio.checked);

	const updateTotal = () => {
		const radio = selected();
		const subtotal = order.subtotal ?? order.total_pembayaran - (order.biaya_layanan ?? 0);
		setText(
			'switch-method-total',
			radio ? formatRupiah(subtotal + calculateServiceFee(readServiceFee(radio), subtotal, order.jumlah_tiket)) : '—',
		);
	};

	const loadMethods = async () => {
		if (methods !== 'none') return;
		methods = 'loading';
		list.replaceChildren(...skeleton);
		try {
			const available = switchableMethods((await api.paymentMethods.list()).data, order.payment_method_id);
			methods = 'ready';
			renderPaymentMethods(list, available, {
				emptyText: 'Belum ada metode lain. Pesananmu tetap bisa dibayar dengan metode yang sekarang.',
			});
			submit.disabled = available.length === 0;
			// Daftar selesai dimuat setelah modal terbuka: pindahkan fokus, kecuali pembeli sudah memindahkannya.
			const active = document.activeElement;
			if (modal.isOpen() && (active === closeButton || !modalEl.contains(active))) radios()[0]?.focus();
		} catch {
			methods = 'none';
			renderLoadError(list, 'Metode pembayaran belum bisa dimuat.', () => {
				closeButton.focus();
				void loadMethods();
			});
		}
	};

	const modal = createModal(modalEl, {
		onOpen: () => void loadMethods(),
		initialFocus: () => selected() ?? radios()[0] ?? closeButton,
		canClose: () => !busy,
	});

	const hide = () => {
		// Tutup lewat modal supaya kunci gulir dan fokus halaman ikut dilepas.
		modal.close();
		toggleHidden(byId('switch-method-section'), true);
	};

	const setChanging = (changing: boolean) => {
		busy = changing;
		radios().forEach((radio) => { radio.disabled = changing; });
		modalEl.querySelectorAll<HTMLButtonElement>('[data-switch-close]').forEach((button) => { button.disabled = changing; });
		if (changing) setBusy(submit, 'Mengganti...');
		else setIdle(submit, SUBMIT_IDLE);
	};

	const changeMethod = async () => {
		const methodId = Number(selected()?.value ?? 0);
		if (!methodId) {
			window.toast.warning('Pilih metode pembayaran terlebih dahulu.', { title: 'Metode pembayaran' });
			return;
		}

		setChanging(true);
		options.pausePolling();
		const outcome = switchOutcome(await api.transaksi.changePaymentMethod(orderId, accessToken, methodId));

		if (outcome.kind === 'replaced') {
			// replace: tombol Kembali tidak boleh membuka pesanan yang sudah tidak berlaku.
			window.location.replace(replacementUrl(orderId, outcome));
			return;
		}

		setChanging(false);
		window.toast.error(outcome.message, { duration: outcome.kind === 'retry' ? 8000 : undefined });
		// Bila penggantian ternyata terjadi, pemantauan status yang membawa pembeli ke pesanan barunya.
		options.resumePolling();
		if (expired) hide();
		else if (outcome.kind === 'refused') modal.close();
		else submit.focus();
	};

	byId('switch-method-btn')?.addEventListener('click', modal.open);
	modalEl.querySelectorAll('[data-switch-close]').forEach((button) => button.addEventListener('click', modal.close));
	list.addEventListener('change', updateTotal);
	submit.addEventListener('click', () => void changeMethod());

	toggleHidden(byId('switch-method-section'), false);

	return () => {
		expired = true;
		if (!busy) hide();
	};
}
