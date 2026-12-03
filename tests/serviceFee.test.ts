import { describe, expect, it } from 'vitest';
import { calculateServiceFee, serviceFeeRateLabel } from '../src/lib/serviceFee';

describe('calculateServiceFee', () => {
	it('mengalikan biaya tetap dengan jumlah tiket', () => {
		expect(calculateServiceFee({ tipe: 'fixed', nilai: 4400 }, 499000, 1)).toBe(4400);
		expect(calculateServiceFee({ tipe: 'fixed', nilai: 4400 }, 1497000, 3)).toBe(13200);
	});

	it('membulatkan biaya persen ke atas', () => {
		// 0,7% × 499.000 = 3.493
		expect(calculateServiceFee({ tipe: 'percent', nilai: 0.7 }, 499000, 1)).toBe(3493);
		// 2% × 499.999 = 9.999,98 → 10.000
		expect(calculateServiceFee({ tipe: 'percent', nilai: 2 }, 499999, 1)).toBe(10000);
	});

	it('tidak menambah Rp1 karena galat pembulatan float', () => {
		// 100000 × 1.1 / 100 = 1100.0000000000002 di float
		expect(calculateServiceFee({ tipe: 'percent', nilai: 1.1 }, 100000, 1)).toBe(1100);
	});

	it('nol bila tanpa biaya, subtotal nol, atau jumlah tiket nol', () => {
		expect(calculateServiceFee({ tipe: 'none', nilai: 0 }, 499000, 1)).toBe(0);
		expect(calculateServiceFee({ tipe: 'percent', nilai: 2 }, 0, 1)).toBe(0);
		expect(calculateServiceFee({ tipe: 'fixed', nilai: 4400 }, 499000, 0)).toBe(0);
		expect(calculateServiceFee({ tipe: 'fixed', nilai: 0 }, 499000, 2)).toBe(0);
	});
});

describe('serviceFeeRateLabel', () => {
	it('menampilkan tarif sesuai tipenya', () => {
		expect(serviceFeeRateLabel({ tipe: 'percent', nilai: 0.7 })).toBe('0,7%');
		expect(serviceFeeRateLabel({ tipe: 'fixed', nilai: 4400 })).toBe('Rp4.400/tiket');
		expect(serviceFeeRateLabel({ tipe: 'none', nilai: 0 })).toBe('');
	});
});
