import { describe, expect, it } from 'vitest';
import { createScriptGate, onFirstInteraction } from '../src/lib/deferredLoad';

describe('onFirstInteraction', () => {
	it('menunggu interaksi pertama lalu berjalan sekali saja', () => {
		const target = new EventTarget();
		let runs = 0;
		onFirstInteraction(target, () => runs++);

		expect(runs).toBe(0);
		target.dispatchEvent(new Event('scroll'));
		expect(runs).toBe(1);
		target.dispatchEvent(new Event('pointerdown'));
		target.dispatchEvent(new Event('keydown'));
		expect(runs).toBe(1);
	});

	it('bisa dipicu seketika tanpa interaksi, dan interaksi berikutnya tidak menjalankannya lagi', () => {
		const target = new EventTarget();
		let runs = 0;
		const now = onFirstInteraction(target, () => runs++);

		now();
		now();
		target.dispatchEvent(new Event('touchstart'));
		expect(runs).toBe(1);
	});

	it('tidak bereaksi pada event selain interaksi', () => {
		const target = new EventTarget();
		let runs = 0;
		onFirstInteraction(target, () => runs++);

		target.dispatchEvent(new Event('load'));
		target.dispatchEvent(new Event('mousemove'));
		expect(runs).toBe(0);
	});
});

describe('createScriptGate', () => {
	it('mengantrekan skrip sampai gerbang dibuka, lalu memuatnya sekali', () => {
		const loaded: string[] = [];
		const gate = createScriptGate((src) => loaded.push(src));

		gate.add('a.js');
		gate.add('b.js');
		expect(loaded).toEqual([]);
		expect(gate.isOpen).toBe(false);

		gate.open();
		gate.open();
		expect(loaded).toEqual(['a.js', 'b.js']);
		expect(gate.isOpen).toBe(true);
	});

	it('memuat skrip seketika bila gerbang sudah terbuka', () => {
		const loaded: string[] = [];
		const gate = createScriptGate((src) => loaded.push(src));

		gate.open();
		gate.add('c.js');
		expect(loaded).toEqual(['c.js']);
	});

	it('menjalankan callback onOpen saat dibuka, atau seketika bila sudah terbuka', () => {
		const gate = createScriptGate(() => {});
		const calls: string[] = [];

		gate.onOpen(() => calls.push('sebelum'));
		expect(calls).toEqual([]);
		gate.open();
		gate.onOpen(() => calls.push('sesudah'));
		gate.open();
		expect(calls).toEqual(['sebelum', 'sesudah']);
	});
});
