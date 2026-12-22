// Perilaku modal yang sama untuk semua dialog: Esc menutup, fokus terkurung di dalam dialog,
// fokus kembali ke pemicunya saat ditutup, dan halaman di belakangnya tidak bisa digulir.

export interface ModalOptions {
	/** Dipanggil tepat sebelum modal terlihat (mis. mengisi isinya). */
	onOpen?: () => void;
	onClose?: () => void;
	/** Kembalikan false untuk menahan modal tetap terbuka (mis. selagi permintaan berjalan). */
	canClose?: () => boolean;
	/** Elemen yang difokuskan saat dibuka; default-nya elemen fokus pertama di dalam modal. */
	initialFocus?: () => HTMLElement | null;
	/**
	 * Lama transisi keluar (ms). Bila diisi, modal memakai atribut `data-open` untuk animasi CSS
	 * dan baru disembunyikan setelah transisinya selesai.
	 */
	animationMs?: number;
}

export interface ModalController {
	open: () => void;
	close: () => void;
	isOpen: () => boolean;
}

const FOCUSABLE = 'a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const focusable = (root: HTMLElement): HTMLElement[] =>
	Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);

export function createModal(modal: HTMLElement, options: ModalOptions = {}): ModalController {
	let open = false;
	let lastFocus: Element | null = null;
	let hideTimer = 0;

	const isOpen = () => open;

	const openModal = () => {
		if (open) return;
		open = true;
		window.clearTimeout(hideTimer);
		lastFocus = document.activeElement;
		options.onOpen?.();
		modal.classList.remove('hidden');
		modal.setAttribute('aria-hidden', 'false');
		document.body.style.overflow = 'hidden';
		if (options.animationMs) {
			requestAnimationFrame(() => {
				if (open) modal.dataset.open = 'true';
			});
		}
		window.setTimeout(() => {
			if (!open) return;
			(options.initialFocus?.() ?? focusable(modal)[0])?.focus();
		}, 50);
	};

	const closeModal = () => {
		if (!open || options.canClose?.() === false) return;
		open = false;
		modal.setAttribute('aria-hidden', 'true');
		document.body.style.overflow = '';
		const hide = () => modal.classList.add('hidden');
		if (options.animationMs) {
			modal.dataset.open = 'false';
			if (prefersReducedMotion()) hide();
			else hideTimer = window.setTimeout(hide, options.animationMs);
		} else {
			hide();
		}
		options.onClose?.();
		if (lastFocus instanceof HTMLElement) lastFocus.focus();
	};

	document.addEventListener('keydown', (event) => {
		if (!open) return;
		if (event.key === 'Escape') {
			closeModal();
			return;
		}
		if (event.key !== 'Tab') return;

		// Kurung fokus: Tab dari elemen terakhir kembali ke yang pertama, dan sebaliknya.
		const items = focusable(modal);
		if (!items.length) {
			event.preventDefault();
			return;
		}
		const first = items[0];
		const last = items[items.length - 1];
		const active = document.activeElement;
		if (!modal.contains(active)) {
			event.preventDefault();
			first.focus();
		} else if (event.shiftKey && active === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && active === last) {
			event.preventDefault();
			first.focus();
		}
	});

	return { open: openModal, close: closeModal, isOpen };
}
