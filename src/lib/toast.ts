// Notifikasi toast global (`window.toast`). Gaya ada di components/ui/Toast.astro, yang juga
// memuat modul ini. Tipe API-nya di types/toast.d.ts.

import type { ToastApi, ToastOptions, ToastType } from '../types/toast';

const CONTAINER_ID = 'za-toast-container';
const MAX_VISIBLE = 4;
const TYPES: ToastType[] = ['success', 'error', 'warning', 'info'];
const ICONS: Record<ToastType, string> = { success: 'check_circle', error: 'error', warning: 'warning', info: 'info' };
const DEFAULT_TITLES: Record<ToastType, string> = { success: 'Berhasil', error: 'Gagal', warning: 'Perhatian', info: 'Info' };

const timers = new WeakMap<HTMLElement, number>();

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function ensureContainer(): HTMLElement {
	let container = document.getElementById(CONTAINER_ID);
	if (!container) {
		container = document.createElement('div');
		container.id = CONTAINER_ID;
		container.className = 'za-toast-container';
		container.setAttribute('aria-live', 'polite');
		container.setAttribute('aria-label', 'Notifikasi');
		document.body.appendChild(container);
	} else if (container.parentElement !== document.body) {
		document.body.appendChild(container);
	}
	return container;
}

function dismiss(toast: HTMLElement | null | undefined): void {
	if (!toast || toast.dataset.leaving === 'true') return;
	toast.dataset.leaving = 'true';
	window.clearTimeout(timers.get(toast));
	timers.delete(toast);

	const remove = () => toast.remove();
	if (prefersReduced()) {
		remove();
		return;
	}
	toast.classList.add('za-toast--leaving');
	toast.addEventListener('animationend', remove, { once: true });
	window.setTimeout(remove, 500);
}

function makeIcon(name: string): HTMLSpanElement {
	const span = document.createElement('span');
	span.className = 'material-symbols-outlined';
	span.setAttribute('aria-hidden', 'true');
	span.textContent = name;
	return span;
}

function show(message: string, options: ToastOptions = {}): HTMLElement {
	const type: ToastType = options.type && TYPES.includes(options.type) ? options.type : 'info';
	const duration = typeof options.duration === 'number' ? options.duration : 4000;
	const title = options.title != null ? options.title : DEFAULT_TITLES[type];
	const container = ensureContainer();

	// Batasi tumpukan: buang yang paling lama bila sudah penuh.
	if (container.children.length >= MAX_VISIBLE) {
		const oldest = container.firstElementChild;
		if (oldest instanceof HTMLElement) dismiss(oldest);
	}

	const toast = document.createElement('div');
	toast.className = `za-toast za-toast--${type}`;
	toast.setAttribute('role', type === 'error' || type === 'warning' ? 'alert' : 'status');

	const iconWrap = document.createElement('div');
	iconWrap.className = 'za-toast__icon';
	iconWrap.appendChild(makeIcon(ICONS[type]));

	const body = document.createElement('div');
	body.className = 'za-toast__body';
	if (title) {
		const titleEl = document.createElement('p');
		titleEl.className = 'za-toast__title';
		titleEl.textContent = title;
		body.appendChild(titleEl);
	}
	if (message) {
		const messageEl = document.createElement('p');
		messageEl.className = 'za-toast__message';
		messageEl.textContent = message;
		body.appendChild(messageEl);
	}

	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'za-toast__close';
	closeBtn.setAttribute('aria-label', 'Tutup notifikasi');
	closeBtn.appendChild(makeIcon('close'));
	closeBtn.addEventListener('click', () => dismiss(toast));

	toast.append(iconWrap, body, closeBtn);

	if (duration > 0) {
		if (prefersReduced()) {
			timers.set(toast, window.setTimeout(() => dismiss(toast), duration));
		} else {
			const progress = document.createElement('div');
			progress.className = 'za-toast__progress';
			progress.style.animationDuration = `${duration}ms`;
			progress.addEventListener('animationend', () => dismiss(toast));
			toast.appendChild(progress);

			// Hitung mundur berhenti selama toast disentuh atau di-hover.
			const pause = () => { progress.style.animationPlayState = 'paused'; };
			const resume = () => { progress.style.animationPlayState = 'running'; };
			toast.addEventListener('mouseenter', pause);
			toast.addEventListener('mouseleave', resume);
			toast.addEventListener('touchstart', pause, { passive: true });
			toast.addEventListener('touchend', resume, { passive: true });
		}
	}

	container.appendChild(toast);
	return toast;
}

const withType = (type: ToastType) => (message: string, options: ToastOptions = {}) => show(message, { ...options, type });

const api: ToastApi = {
	show,
	info: withType('info'),
	success: withType('success'),
	warning: withType('warning'),
	error: withType('error'),
	dismiss,
};

// Halaman memanggil window.toast dari skrip lain; pasang sekali saja.
if (typeof window !== 'undefined' && !window.toast) window.toast = api;

export default api;
