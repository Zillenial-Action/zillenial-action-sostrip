// Logika halaman /payment: memuat transaksi, menampilkan instruksi sesuai kanal, hitung mundur
// batas waktu, dan memantau status sampai lunas/gagal. Markup-nya di pages/payment.astro.

import { api, ApiError, type PaymentChannel, type PaymentInstructions, type TransaksiStatus } from '../lib/api';
import { byId, copyText, icon, setBusy, setIdle, setText, toggleHidden } from '../lib/dom';
import { formatDateMedium, formatRupiah } from '../lib/format';
import { formatCountdown, parseExpiry } from '../lib/paymentDeadline';
import { bankCodeFor, bankName, channelLabel, hasUsableInstructions, howToFor, parseStep, type HowToGroup } from '../lib/payment/instructions';
import { startStatusPolling } from '../lib/payment/statusPoll';
import { paymentUrl, readPaymentParams, resultUrl } from '../lib/payment/urls';
import { trackInitiateCheckout } from '../lib/pixel';
import { setupMethodSwitch } from './payment-method-switch';

const CONFIRM_IDLE = { icon: 'check_circle', label: 'Saya Sudah Bayar' } as const;
const COPY_IDLE = { icon: 'content_copy', label: 'Salin', iconSizeClass: 'text-[16px]' } as const;
/** Bagian yang disembunyikan selama panel "gagal memuat" tampil. */
const LOAD_SECTIONS = ['payment-timer-section', 'order-summary-section', 'confirm-section'];

interface PageState {
	orderId: string;
	accessToken: string;
	/** Batas waktu pembayaran (epoch ms); null bila backend tidak mengirim expiry_time. */
	deadline: number | null;
	expired: boolean;
	eventSlug: string;
	/** True setelah instruksi dirender, supaya "Coba lagi" tidak memasang listener dua kali. */
	rendered: boolean;
	hideMethodSwitch: () => void;
	replacement?: TransaksiStatus['pengganti'];
}

// ── Panduan cara bayar ──────────────────────────────────────────────────────

function howToNode(group: HowToGroup, open: boolean): HTMLDetailsElement {
	const details = document.createElement('details');
	details.className = 'howto overflow-hidden rounded-2xl border border-outline-variant/40 bg-white shadow-[0_6px_18px_-14px_rgba(80,67,78,0.35)]';
	details.open = open;

	const summary = document.createElement('summary');
	summary.className = 'flex min-h-11 cursor-pointer list-none items-center justify-between px-md py-sm';
	const label = document.createElement('span');
	label.className = 'text-sm font-black text-on-surface';
	label.textContent = group.label;
	const chevron = icon('expand_more', 'howto-chevron text-[20px] text-on-surface-variant transition-transform');
	summary.append(label, chevron);

	const list = document.createElement('ol');
	list.className = 'space-y-sm px-md pb-md';
	group.steps.forEach((step, index) => {
		const item = document.createElement('li');
		item.className = 'flex gap-sm';

		const number = document.createElement('span');
		number.className = 'mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-black text-primary';
		number.textContent = String(index + 1);

		const text = document.createElement('span');
		text.className = 'text-body-sm text-on-surface-variant';
		parseStep(step).forEach((part) => {
			if (!part.bold) {
				text.append(part.text);
				return;
			}
			const strong = document.createElement('strong');
			strong.textContent = part.text;
			text.append(strong);
		});

		item.append(number, text);
		list.append(item);
	});

	details.append(summary, list);
	return details;
}

function renderHowTo(containerId: string, groups: HowToGroup[]): void {
	// Panduan pertama terbuka supaya langkahnya langsung terlihat.
	byId(containerId)?.replaceChildren(...groups.map((group, index) => howToNode(group, index === 0)));
}

// ── Instruksi per kanal ─────────────────────────────────────────────────────

function bindCopy(buttonId: string, value: string, successMessage: string): void {
	const button = byId<HTMLButtonElement>(buttonId);
	if (!button) return;
	button.addEventListener('click', async () => {
		if (!(await copyText(value.replace(/\s/g, '')))) {
			window.toast.warning('Gagal menyalin. Salin nomor secara manual.');
			return;
		}
		setIdle(button, { icon: 'check', label: 'Tersalin!', iconSizeClass: 'text-[16px]' });
		window.toast.success(successMessage, { duration: 2500 });
		window.setTimeout(() => setIdle(button, COPY_IDLE), 2000);
	});
}

function renderBankInstructions(channel: PaymentChannel, instructions: PaymentInstructions): void {
	const isBill = channel === 'echannel';
	const number = isBill ? (instructions.bill_key ?? instructions.va_number ?? '—') : (instructions.va_number ?? '—');
	const billerCode = instructions.biller_code ?? '';

	setText('va-bank-label', bankName(bankCodeFor(channel, instructions)));
	setText('va-number-label', isBill ? 'Kode pembayaran (bill key)' : 'Nomor Virtual Account');
	setText('va-number', number);
	bindCopy('copy-va-btn', number, isBill ? 'Kode pembayaran disalin.' : 'Nomor Virtual Account disalin.');

	// Mandiri Bill Payment butuh dua nomor: kode perusahaan + kode pembayaran.
	if (isBill && billerCode) {
		setText('va-biller-code', billerCode);
		toggleHidden(byId('va-biller-row'), false);
		bindCopy('copy-biller-btn', billerCode, 'Kode perusahaan disalin.');
	}

	renderHowTo('va-how-to', howToFor(channel, instructions));
	toggleHidden(byId('va-instruction'), false);
}

function renderEwalletInstructions(channel: PaymentChannel, instructions: PaymentInstructions): void {
	setText('ew-name-label', channelLabel(channel));

	const openButton = byId<HTMLButtonElement>('ew-open-btn');
	const deeplink = instructions.deeplink_url;
	if (openButton && deeplink) {
		openButton.addEventListener('click', () => { window.location.href = deeplink; });
	} else {
		// Tanpa deeplink tombolnya tidak melakukan apa-apa; QR di bawahnya yang dipakai.
		toggleHidden(openButton, true, 'flex');
	}

	const qrImage = byId<HTMLImageElement>('ew-qr-img');
	if (qrImage && instructions.qr_url) {
		qrImage.src = instructions.qr_url;
		toggleHidden(byId('ew-qr-section'), false);
	}

	renderHowTo('ew-how-to', howToFor(channel, instructions));
	toggleHidden(byId('ew-instruction'), false);
}

function renderQrisInstructions(instructions: PaymentInstructions): void {
	const qrImage = byId<HTMLImageElement>('qris-qr-img');
	if (qrImage && instructions.qr_url) {
		qrImage.src = instructions.qr_url;
		toggleHidden(qrImage, false);
		toggleHidden(byId('qris-qr-placeholder'), true, 'flex');
		const caption = byId('qris-qr-caption');
		if (caption) {
			caption.textContent = 'Scan dengan aplikasi e-wallet atau mobile banking kamu.';
			caption.setAttribute('aria-busy', 'false');
		}
	}
	toggleHidden(byId('qris-instruction'), false);
}

function renderInstructions(channel: PaymentChannel | null | undefined, instructions: PaymentInstructions): void {
	if (channel === 'bank_transfer' || channel === 'echannel') renderBankInstructions(channel, instructions);
	else if (channel === 'gopay' || channel === 'shopeepay') renderEwalletInstructions(channel, instructions);
	else if (channel === 'qris') renderQrisInstructions(instructions);
	// Kanal tanpa instruksi khusus (mis. kartu, bila suatu saat diaktifkan).
	else toggleHidden(byId('cc-instruction'), false);

	toggleHidden(byId('payment-instruction-section'), false);
}

function showInstructionsUnavailable(): void {
	setText('page-title', 'Instruksi Belum Tersedia');
	setText('page-subtitle', 'Instruksi pembayaran belum tersedia. Silakan ulangi checkout atau hubungi admin.');
	toggleHidden(byId('payment-timer-section'), true, 'flex');
	const confirm = byId<HTMLButtonElement>('confirm-btn');
	if (confirm) {
		setIdle(confirm, { icon: 'error', label: 'Instruksi Belum Tersedia' });
		confirm.disabled = true;
	}
}

// ── Ringkasan pesanan ───────────────────────────────────────────────────────

function renderSummary(data: TransaksiStatus): void {
	const instructions = data.payment_instructions ?? {};
	const total = formatRupiah(data.total_pembayaran);

	setText('order-title', data.event.name);
	setText('order-date', formatDateMedium(data.event.waktu_mulai, data.event.waktu_mulai ?? ''));
	setText('order-ticket', data.event.name);
	setText('order-qty', `${data.jumlah_tiket} tiket`);
	setText('order-method', channelLabel(data.payment_channel, instructions));
	setText('order-total', total);
	['va-total', 'ew-total', 'qris-total', 'cc-total'].forEach((id) => setText(id, total));

	const fee = data.biaya_layanan ?? 0;
	if (fee > 0) {
		setText('order-subtotal', formatRupiah(data.subtotal ?? data.total_pembayaran - fee));
		setText('order-fee', formatRupiah(fee));
		toggleHidden(byId('order-subtotal-row'), false, 'flex');
		toggleHidden(byId('order-fee-row'), false, 'flex');
	}

	const image = byId<HTMLImageElement>('order-img');
	if (image && data.event.image) {
		image.src = data.event.image;
		image.alt = data.event.name;
	}

	toggleHidden(byId('order-skeleton'), true);
	toggleHidden(byId('order-real'), false);
}

// ── Batas waktu ─────────────────────────────────────────────────────────────

function showExpired(state: PageState): void {
	if (state.expired) return;
	state.expired = true;
	setText('page-title', 'Waktu Pembayaran Habis');
	setText('page-subtitle', 'Batas waktu pesanan ini sudah lewat.');
	setText('countdown-display', formatCountdown(0));

	const timer = byId('payment-timer-section');
	timer?.classList.replace('border-warning/30', 'border-error/30');
	timer?.classList.replace('bg-warning-container/30', 'bg-error-container/20');

	toggleHidden(byId('payment-instruction-section'), true);
	toggleHidden(byId('confirm-section'), true);
	state.hideMethodSwitch();
	toggleHidden(byId('payment-expired'), false);

	const reorder = byId<HTMLAnchorElement>('expired-reorder-link');
	if (reorder && state.eventSlug) reorder.href = `/events/${encodeURIComponent(state.eventSlug)}`;
}

/** Tanpa expiry_time tidak ada hitung mundur: lebih baik kosong daripada angka tebakan. */
function startCountdown(state: PageState): void {
	const { deadline } = state;
	if (deadline === null) {
		toggleHidden(byId('payment-timer-section'), true, 'flex');
		return;
	}

	let interval = 0;
	const tick = () => {
		const remaining = deadline - Date.now();
		if (remaining <= 0) {
			window.clearInterval(interval);
			showExpired(state);
			return;
		}
		setText('countdown-display', formatCountdown(remaining));
	};
	tick();
	if (!state.expired) interval = window.setInterval(tick, 1000);
}

// ── Status ──────────────────────────────────────────────────────────────────

function goToResult(state: PageState, status: 'Success' | 'Failed'): void {
	const url = resultUrl(state, status, state.replacement);
	// Pesanan yang sudah diganti tidak boleh dibuka lagi lewat tombol Kembali.
	if (state.replacement) window.location.replace(url);
	else window.location.href = url;
}

async function fetchStatus(state: PageState): Promise<TransaksiStatus['status_pembayaran']> {
	const { data } = await api.transaksi.status(state.orderId, state.accessToken);
	state.replacement = data.pengganti;
	return data.status_pembayaran;
}

/** Tombol "Saya Sudah Bayar": cek sekali sekarang; konfirmasi otomatis tetap dari polling. */
function setupConfirmButton(state: PageState): void {
	const button = byId<HTMLButtonElement>('confirm-btn');
	if (!button) return;
	button.addEventListener('click', async () => {
		setBusy(button, 'Memeriksa...');
		try {
			const status = await fetchStatus(state);
			if (status === 'Pending') window.location.href = paymentUrl('/payment/pending', state.orderId, state.accessToken);
			else goToResult(state, status);
		} catch {
			window.toast.warning('Status belum bisa dicek. Coba lagi sebentar.');
			setIdle(button, CONFIRM_IDLE);
		}
	});
}

// ── Memuat transaksi ────────────────────────────────────────────────────────

function setLoadError(failed: boolean): void {
	toggleHidden(byId('payment-load-error'), !failed);
	LOAD_SECTIONS.forEach((id) => byId(id)?.classList.toggle('hidden', failed));
}

async function load(state: PageState): Promise<void> {
	let data: TransaksiStatus;
	try {
		data = (await api.transaksi.status(state.orderId, state.accessToken)).data;
	} catch (error) {
		// Pesanan tidak ditemukan / akses ditolak: tidak ada yang bisa dicoba ulang.
		if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
			window.location.replace('/events');
			return;
		}
		// Gangguan jaringan atau server: pesanan tetap ada, jadi tetap di halaman ini.
		setLoadError(true);
		return;
	}

	state.eventSlug = data.event.slug ?? '';
	renderSummary(data);

	if (data.status_pembayaran !== 'Pending') {
		state.replacement = data.pengganti;
		goToResult(state, data.status_pembayaran);
		return;
	}
	if (state.rendered) return;
	state.rendered = true;

	// Hasil ganti metode bukan checkout baru: sudah tercatat di pixel lewat pesanan sebelumnya.
	if (!data.hasil_ganti_metode) {
		trackInitiateCheckout({ id: String(data.event.id), name: data.event.name, value: data.total_pembayaran }, state.orderId);
	}

	const instructions = data.payment_instructions ?? {};
	if (!hasUsableInstructions(data.payment_channel, instructions)) {
		showInstructionsUnavailable();
		return;
	}

	renderInstructions(data.payment_channel, instructions);
	state.deadline = parseExpiry(instructions.expiry_time);

	const startPolling = () => startStatusPolling({
		fetchStatus: () => fetchStatus(state),
		onSettled: (status) => goToResult(state, status),
		getDeadline: () => state.deadline,
		isHidden: () => document.hidden,
	});
	let stopPolling = startPolling();
	state.hideMethodSwitch = setupMethodSwitch({
		orderId: state.orderId,
		accessToken: state.accessToken,
		order: data,
		pausePolling: () => stopPolling(),
		resumePolling: () => { stopPolling = startPolling(); },
	});
	// Setelah tombol ganti metode: bila batas waktu sudah lewat, tombolnya ikut disembunyikan.
	startCountdown(state);
}

export function initPaymentPage(): void {
	const { orderId, accessToken } = readPaymentParams();
	if (!orderId) {
		window.location.replace('/events');
		return;
	}

	const state: PageState = { orderId, accessToken, deadline: null, expired: false, eventSlug: '', rendered: false, hideMethodSwitch: () => {} };
	setText('order-id', orderId);
	setupConfirmButton(state);
	byId('payment-retry-btn')?.addEventListener('click', () => {
		setLoadError(false);
		void load(state);
	});
	void load(state);
}
