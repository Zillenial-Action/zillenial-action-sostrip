// Penundaan skrip pihak ketiga (pixel) sampai pengunjung berinteraksi. Skrip seperti itu berat
// di main thread; memuatnya setelah interaksi pertama menjaga halaman tetap cepat saat dibuka.

export const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;

const LISTENER_OPTIONS: AddEventListenerOptions = { capture: true, passive: true };

/**
 * Jalankan `run` sekali, pada interaksi pertama di `target` (biasanya `window`).
 * Mengembalikan pemicu untuk menjalankannya seketika; listener dilepas setelah berjalan.
 */
export function onFirstInteraction(target: EventTarget, run: () => void): () => void {
	let done = false;
	const fire = () => {
		if (done) return;
		done = true;
		INTERACTION_EVENTS.forEach((type) => target.removeEventListener(type, fire, LISTENER_OPTIONS));
		run();
	};
	INTERACTION_EVENTS.forEach((type) => target.addEventListener(type, fire, LISTENER_OPTIONS));
	return fire;
}

export interface ScriptGate {
	/** Muat skrip sekarang bila gerbang sudah terbuka, atau antrekan sampai terbuka. */
	add(src: string): void;
	/** Buka gerbang: muat semua skrip yang mengantre. Aman dipanggil berkali-kali. */
	open(): void;
	/** Jalankan `callback` saat gerbang terbuka (seketika bila sudah terbuka). */
	onOpen(callback: () => void): void;
	readonly isOpen: boolean;
}

/** Antrean skrip yang baru disisipkan ke halaman setelah `open()` dipanggil. */
export function createScriptGate(load: (src: string) => void): ScriptGate {
	let opened = false;
	const pending: string[] = [];
	const listeners: Array<() => void> = [];

	return {
		add(src) {
			if (opened) load(src);
			else pending.push(src);
		},
		open() {
			if (opened) return;
			opened = true;
			pending.splice(0).forEach(load);
			listeners.splice(0).forEach((callback) => callback());
		},
		onOpen(callback) {
			if (opened) callback();
			else listeners.push(callback);
		},
		get isOpen() {
			return opened;
		},
	};
}
