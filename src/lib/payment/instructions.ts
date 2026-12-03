// Aturan dan teks instruksi pembayaran per kanal Midtrans. Murni data + fungsi tanpa DOM,
// supaya bisa diuji; halaman /payment yang merendernya.

import type { PaymentChannel, PaymentInstructions } from '../api';

export interface HowToGroup {
	label: string;
	/** Teks langkah; bagian di antara `**…**` ditampilkan tebal. */
	steps: string[];
}

const BANK_NAMES: Record<string, string> = {
	bca: 'BCA',
	bni: 'BNI',
	bri: 'BRI',
	mandiri: 'Mandiri',
	permata: 'Permata',
	cimb: 'CIMB Niaga',
};

export const bankName = (code: string): string => BANK_NAMES[code] ?? code.toUpperCase();

/**
 * Kode bank yang dipakai untuk memilih panduan. Midtrans tidak mengirim `bank` untuk
 * echannel; kanal itu selalu Mandiri Bill Payment.
 */
export const bankCodeFor = (channel: PaymentChannel | null | undefined, instructions: PaymentInstructions): string =>
	channel === 'echannel' ? 'mandiri' : (instructions.bank ?? '');

/** Nama metode untuk ringkasan pesanan, mis. "BCA Virtual Account". */
export function channelLabel(channel: PaymentChannel | null | undefined, instructions: PaymentInstructions = {}): string {
	switch (channel) {
		case 'bank_transfer':
			return `${bankName(instructions.bank ?? '')} Virtual Account`.trim();
		case 'echannel':
			return 'Mandiri Bill Payment';
		case 'gopay':
			return 'GoPay';
		case 'shopeepay':
			return 'ShopeePay';
		case 'qris':
			return 'QRIS';
		default:
			return 'Kartu Kredit / Debit';
	}
}

/** False bila backend belum punya data yang dibutuhkan untuk membayar lewat kanal ini. */
export function hasUsableInstructions(channel: PaymentChannel | null | undefined, instructions: PaymentInstructions = {}): boolean {
	switch (channel) {
		case 'bank_transfer':
			return Boolean(instructions.bank && instructions.va_number);
		case 'echannel':
			return Boolean(instructions.bill_key && instructions.biller_code);
		case 'qris':
			return Boolean(instructions.qr_url);
		case 'gopay':
		case 'shopeepay':
			return Boolean(instructions.deeplink_url || instructions.qr_url);
		default:
			return true;
	}
}

const VA_HOWTO: Record<string, HowToGroup[]> = {
	bca: [
		{
			label: 'ATM BCA',
			steps: [
				'Masukkan kartu ATM BCA dan PIN kamu.',
				'Pilih menu **Transaksi Lainnya** → **Transfer** → **Ke Rekening BCA Virtual Account**.',
				'Masukkan nomor VA di atas lalu tekan **Benar**.',
				'Periksa detail pembayaran, pastikan nominal sesuai.',
				'Tekan **Ya** untuk menyelesaikan transaksi.',
			],
		},
		{
			label: 'BCA Mobile / myBCA',
			steps: [
				'Login ke aplikasi BCA Mobile atau myBCA.',
				'Pilih **m-BCA** → **m-Transfer** → **BCA Virtual Account**.',
				'Masukkan nomor VA di atas.',
				'Periksa detail dan masukkan PIN m-BCA.',
				'Transaksi selesai, simpan bukti bayar.',
			],
		},
		{
			label: 'Internet Banking BCA (KlikBCA)',
			steps: [
				'Login ke klikbca.com.',
				'Pilih **Pembayaran** → **BCA Virtual Account**.',
				'Masukkan nomor VA di atas dan klik **Lanjutkan**.',
				'Periksa detail, masukkan KEYBCA APPLI 1, klik **Kirim**.',
			],
		},
	],
	bni: [
		{
			label: 'ATM BNI',
			steps: [
				'Masukkan kartu ATM dan PIN kamu.',
				'Pilih **Menu Lainnya** → **Transfer** → **Ke Rekening BNI**.',
				'Masukkan nomor VA di atas.',
				'Masukkan nominal sesuai total tagihan.',
				'Konfirmasi dan selesaikan transaksi.',
			],
		},
		{
			label: 'BNI Mobile Banking',
			steps: [
				'Login ke BNI Mobile Banking.',
				'Pilih **Transfer** → **Virtual Account Billing**.',
				'Masukkan nomor VA di atas.',
				'Pilih rekening debit dan konfirmasi.',
				'Masukkan password transaksi.',
			],
		},
	],
	bri: [
		{
			label: 'ATM BRI',
			steps: [
				'Masukkan kartu ATM BRI dan PIN kamu.',
				'Pilih **Transaksi Lain** → **Pembayaran** → **Lainnya** → **BRIVA**.',
				'Masukkan nomor VA di atas.',
				'Konfirmasi nominal dan selesaikan transaksi.',
			],
		},
		{
			label: 'BRImo (BRI Mobile)',
			steps: [
				'Login ke aplikasi BRImo.',
				'Pilih **BRIVA**.',
				'Masukkan nomor VA di atas.',
				'Periksa detail dan masukkan PIN.',
			],
		},
	],
	permata: [
		{
			label: 'ATM Permata / ATM Bersama',
			steps: [
				'Masukkan kartu ATM dan PIN kamu.',
				'Pilih **Transaksi Lainnya** → **Pembayaran** → **Virtual Account**.',
				'Masukkan nomor VA di atas.',
				'Konfirmasi detail dan selesaikan transaksi.',
			],
		},
		{
			label: 'PermataMobile X',
			steps: [
				'Login ke PermataMobile X.',
				'Pilih **Bayar Tagihan** → **Virtual Account**.',
				'Masukkan nomor VA di atas dan konfirmasi.',
			],
		},
	],
	cimb: [
		{
			label: 'ATM CIMB Niaga',
			steps: [
				'Masukkan kartu ATM CIMB Niaga dan PIN kamu.',
				'Pilih **Pembayaran** → **Virtual Account**.',
				'Masukkan nomor VA di atas.',
				'Konfirmasi dan selesaikan transaksi.',
			],
		},
		{
			label: 'OCTO Mobile',
			steps: [
				'Login ke OCTO Mobile.',
				'Pilih **Transfer** → **Virtual Account**.',
				'Masukkan nomor VA di atas dan konfirmasi.',
			],
		},
	],
};

/**
 * Mandiri memakai Bill Payment: kode perusahaan berasal dari API (biller_code), bukan angka
 * tetap, karena nilainya ditentukan Midtrans per merchant/lingkungan.
 */
function mandiriHowTo(billerCode: string): HowToGroup[] {
	// Hanya angka yang boleh masuk ke teks, supaya penanda **…** tidak bisa disisipi.
	const safeCode = billerCode.replace(/\D/g, '');
	const company = safeCode ? `kode perusahaan **${safeCode}**` : 'kode perusahaan yang tertera di atas';
	return [
		{
			label: 'ATM Mandiri',
			steps: [
				'Masukkan kartu ATM Mandiri dan PIN kamu.',
				'Pilih **Bayar/Beli** → **Lainnya** → **Multi Payment**.',
				`Masukkan ${company}, lalu tekan **Benar**.`,
				'Masukkan kode pembayaran di atas, lalu konfirmasi detail pembayaran.',
			],
		},
		{
			label: 'Livin by Mandiri',
			steps: [
				'Login ke aplikasi Livin by Mandiri.',
				'Pilih **Bayar** → **Multipayment**.',
				`Cari penyedia layanan dengan ${company}.`,
				'Masukkan kode pembayaran di atas, lalu konfirmasi dan selesaikan pembayaran.',
			],
		},
	];
}

const EWALLET_HOWTO: Partial<Record<PaymentChannel, HowToGroup[]>> = {
	gopay: [
		{
			label: 'Cara bayar GoPay',
			steps: [
				'Klik tombol **Buka Aplikasi** di atas atau buka Gojek.',
				'Konfirmasi pembayaran yang muncul.',
				'Masukkan PIN GoPay kamu.',
				'Pembayaran selesai, simpan bukti.',
			],
		},
	],
	shopeepay: [
		{
			label: 'Cara bayar ShopeePay',
			steps: [
				'Klik tombol **Buka Aplikasi** atau buka Shopee.',
				'Pilih **ShopeePay** dan konfirmasi pembayaran.',
				'Masukkan PIN ShopeePay kamu.',
			],
		},
	],
};

/** Panduan langkah demi langkah untuk kanal ini; kosong bila tidak ada panduan khusus. */
export function howToFor(channel: PaymentChannel | null | undefined, instructions: PaymentInstructions = {}): HowToGroup[] {
	if (channel === 'bank_transfer' || channel === 'echannel') {
		const bank = bankCodeFor(channel, instructions);
		return bank === 'mandiri' ? mandiriHowTo(instructions.biller_code ?? '') : (VA_HOWTO[bank] ?? []);
	}
	return (channel && EWALLET_HOWTO[channel]) || [];
}

export interface StepPart {
	text: string;
	bold: boolean;
}

/** Pecah teks langkah menjadi bagian biasa dan tebal berdasarkan penanda `**…**`. */
export function parseStep(step: string): StepPart[] {
	return step
		.split('**')
		.map((text, index) => ({ text, bold: index % 2 === 1 }))
		.filter((part) => part.text !== '');
}
