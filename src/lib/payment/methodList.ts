// Daftar metode pembayaran berkelompok, dipakai modal di halaman checkout dan modal "Ganti
// metode" di halaman bayar. Template-nya di components/checkout/PaymentMethodTemplates.astro.

import type { PaymentMethod } from '../api';
import { bind } from '../csr';
import { serviceFeeRateLabel } from '../serviceFee';

const PAYMENT_GROUPS = [
	{ key: 'va', title: 'Virtual Account' },
	{ key: 'ewallet', title: 'E-Wallet' },
	{ key: 'qris', title: 'QRIS' },
	{ key: 'card', title: 'Kartu Kredit / Debit' },
	{ key: 'other', title: 'Metode Lain' },
] as const;

export type PaymentGroupKey = typeof PAYMENT_GROUPS[number]['key'];

export function groupPaymentMethod(method: PaymentMethod): PaymentGroupKey {
	const channel = method.midtrans_payment_type ?? '';
	const text = `${method.name} ${method.type} ${channel}`.toLowerCase();
	const has = (...words: string[]) => words.some((word) => text.includes(word));

	if (channel === 'bank_transfer' || channel === 'echannel' || has('virtual account', 'bill payment')) return 'va';
	if (channel === 'gopay' || channel === 'shopeepay' || has('gopay', 'shopee', 'wallet')) return 'ewallet';
	if (channel === 'qris' || has('qris')) return 'qris';
	if (has('credit', 'debit', 'kartu', 'card')) return 'card';
	return 'other';
}

/** Metode yang bisa dipakai sebagai pengganti: punya instruksi bayar sendiri dan bukan yang sekarang. */
export const switchableMethods = (methods: PaymentMethod[], currentId: number | null | undefined): PaymentMethod[] =>
	methods.filter((method) => method.midtrans_payment_type && method.id !== currentId);

export interface RenderMethodsOptions {
	/** Langsung pilih metode pertama. */
	selectFirst?: boolean;
	/** Teks bila tidak ada metode yang bisa dipilih. */
	emptyText?: string;
}

export function renderPaymentMethods(list: HTMLElement, methods: PaymentMethod[], options: RenderMethodsOptions = {}): void {
	const groupTpl = document.querySelector<HTMLTemplateElement>('[data-pm-group-tpl]')?.content.firstElementChild;
	const itemTpl = document.querySelector<HTMLTemplateElement>('[data-pm-tpl]')?.content.firstElementChild;
	if (!groupTpl || !itemTpl) return;

	if (methods.length === 0) {
		const empty = document.createElement('p');
		empty.className = 'text-sm text-on-surface-variant';
		empty.textContent = options.emptyText ?? 'Tidak ada metode pembayaran yang tersedia.';
		list.replaceChildren(empty);
		return;
	}

	list.replaceChildren();
	let optionIndex = 0;

	PAYMENT_GROUPS.forEach((group) => {
		const groupMethods = methods.filter((method) => groupPaymentMethod(method) === group.key);
		if (!groupMethods.length) return;

		const groupNode = groupTpl.cloneNode(true) as HTMLElement;
		const title = groupNode.querySelector('[data-pm-group-title]');
		const count = groupNode.querySelector('[data-pm-group-count]');
		const items = groupNode.querySelector('[data-pm-group-items]');

		groupNode.dataset.pmGroupKey = group.key;
		if (title) title.textContent = group.title;
		if (count) count.textContent = `${groupMethods.length} metode`;

		groupMethods.forEach((method) => {
			const itemNode = itemTpl.cloneNode(true) as HTMLElement;
			bind(itemNode, { name: method.name, image: method.image ?? '' });

			const radio = itemNode.querySelector('[data-pm-radio]');
			const fee = method.biaya_layanan ?? { tipe: 'none', nilai: 0 };
			if (radio instanceof HTMLInputElement) {
				radio.value = String(method.id);
				radio.dataset.feeTipe = fee.tipe;
				radio.dataset.feeNilai = String(fee.nilai);
				radio.checked = Boolean(options.selectFirst) && optionIndex === 0;
				radio.required = optionIndex === 0;
			}

			const feeLabel = itemNode.querySelector('[data-pm-fee]');
			const rate = serviceFeeRateLabel(fee);
			if (feeLabel && rate) {
				feeLabel.textContent = `+ Biaya layanan ${rate}`;
				feeLabel.classList.remove('hidden');
			}

			const img = itemNode.querySelector('[data-pm-image]');
			if (img && method.image) img.classList.remove('hidden');
			else img?.remove();

			items?.appendChild(itemNode);
			optionIndex++;
		});

		list.appendChild(groupNode);
	});
}
