import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bind } from '../src/lib/csr';

// Test berjalan tanpa DOM; cukup elemen tiruan yang dipakai bind().
class FakeElement {
	attributes: Record<string, string> = {};
	constructor(public dataset: Record<string, string>) {}
	setAttribute(name: string, value: string) {
		this.attributes[name] = value;
	}
}

const rootWith = (elements: FakeElement[]) => ({
	querySelectorAll: (selector: string) => {
		const key = selector.match(/^\[data-(bind(?:-[a-z-]+)?)\]$/)?.[1] ?? '';
		const prop = key.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
		return elements.filter((el) => prop in el.dataset);
	},
});

describe('bind', () => {
	const original = (globalThis as { HTMLElement?: unknown }).HTMLElement;
	beforeEach(() => {
		(globalThis as { HTMLElement?: unknown }).HTMLElement = class {};
	});
	afterEach(() => {
		(globalThis as { HTMLElement?: unknown }).HTMLElement = original;
	});

	it('mengisi aria-label dari data, supaya tiap kartu punya nama aksesibel sendiri', () => {
		const link = new FakeElement({ bindAriaLabel: 'ariaLabel' });
		bind(rootWith([link]) as unknown as ParentNode, { ariaLabel: 'Lihat detail Saba Baduy' });
		expect(link.attributes['aria-label']).toBe('Lihat detail Saba Baduy');
	});

	it('membiarkan aria-label bawaan bila datanya kosong', () => {
		const link = new FakeElement({ bindAriaLabel: 'ariaLabel' });
		bind(rootWith([link]) as unknown as ParentNode, { ariaLabel: '' });
		expect(link.attributes).toEqual({});
	});
});
