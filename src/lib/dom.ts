// Pembantu DOM kecil yang dipakai skrip halaman. Semuanya membuat node lewat DOM API
// (bukan innerHTML), jadi aman dipakai dengan teks dari API.

export const byId = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

export function setText(id: string, value: string): void {
	const node = byId(id);
	if (node) node.textContent = value;
}

/** Tampilkan/sembunyikan elemen yang memakai kelas Tailwind `hidden`; `display` = kelas saat tampil. */
export function toggleHidden(node: Element | null, hidden: boolean, display = ''): void {
	if (!node) return;
	node.classList.toggle('hidden', hidden);
	if (display) node.classList.toggle(display, !hidden);
}

export function icon(name: string, sizeClass = 'text-[18px]'): HTMLSpanElement {
	const span = document.createElement('span');
	span.className = `material-symbols-outlined ${sizeClass}`;
	span.setAttribute('aria-hidden', 'true');
	span.textContent = name;
	return span;
}

function spinner(): HTMLSpanElement {
	const span = document.createElement('span');
	span.className = 'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent';
	span.setAttribute('aria-hidden', 'true');
	return span;
}

export interface ButtonContent {
	label: string;
	/** Nama ikon Material Symbols di kiri label. */
	icon?: string;
	iconSizeClass?: string;
}

/** Ganti isi tombol dengan ikon + label. */
export function setButtonContent(button: HTMLElement, content: ButtonContent): void {
	const label = document.createElement('span');
	label.textContent = content.label;
	button.replaceChildren(...(content.icon ? [icon(content.icon, content.iconSizeClass)] : []), label);
}

/**
 * Tandai tombol sedang memproses: nonaktif, `aria-busy`, dan spinner dengan label sementara.
 * Panggil `setIdle` setelah selesai untuk mengembalikan isinya.
 */
export function setBusy(button: HTMLButtonElement, label: string): void {
	button.disabled = true;
	button.setAttribute('aria-busy', 'true');
	const text = document.createElement('span');
	text.textContent = label;
	button.replaceChildren(spinner(), text);
}

export function setIdle(button: HTMLButtonElement, content: ButtonContent): void {
	button.disabled = false;
	button.removeAttribute('aria-busy');
	setButtonContent(button, content);
}

/** Salin teks ke clipboard; false bila browser menolak atau tidak mendukung. */
export async function copyText(value: string): Promise<boolean> {
	if (!navigator.clipboard) return false;
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		return false;
	}
}
