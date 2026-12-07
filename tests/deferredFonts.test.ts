import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeferredFonts } from '../src/lib/deferredFonts';

// Test berjalan tanpa DOM: template, <head>, dan Paint Timing API dibuat tiruan.

let appended: number;
let template: { removed: boolean; content: { cloneNode: () => object }; remove: () => void } | null;
let paintEntries: string[];
let observers: Array<{ callback: (list: { getEntriesByName: (name: string) => unknown[] }) => void; disconnected: boolean }>;
let rafCallbacks: Array<() => void>;

const emitPaint = (name: string) => {
	observers.forEach((observer) => {
		if (!observer.disconnected) observer.callback({ getEntriesByName: (n) => (n === name ? [{}] : []) });
	});
};

beforeEach(() => {
	vi.useFakeTimers();
	appended = 0;
	paintEntries = [];
	observers = [];
	rafCallbacks = [];
	template = {
		removed: false,
		content: { cloneNode: () => ({}) },
		remove() {
			this.removed = true;
		},
	};
	vi.stubGlobal('document', {
		querySelector: () => (template && !template.removed ? template : null),
		head: { appendChild: () => appended++ },
	});
	vi.stubGlobal('performance', {
		getEntriesByName: (name: string) => (paintEntries.includes(name) ? [{}] : []),
	});
	class FakeObserver {
		static supportedEntryTypes = ['paint'];
		entry: (typeof observers)[number];
		constructor(callback: (typeof observers)[number]['callback']) {
			this.entry = { callback, disconnected: false };
			observers.push(this.entry);
		}
		observe() {}
		disconnect() {
			this.entry.disconnected = true;
		}
	}
	vi.stubGlobal('PerformanceObserver', FakeObserver);
	vi.stubGlobal('requestAnimationFrame', (cb: () => void) => rafCallbacks.push(cb));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('loadDeferredFonts', () => {
	it('tidak melakukan apa pun bila halaman tidak punya template font', () => {
		template = null;
		loadDeferredFonts();
		vi.advanceTimersByTime(5000);
		expect(appended).toBe(0);
	});

	it('menyisipkan seketika bila first contentful paint sudah terjadi', () => {
		paintEntries.push('first-contentful-paint');
		loadDeferredFonts();
		expect(appended).toBe(1);
		expect(template?.removed).toBe(true);
	});

	it('menunggu first contentful paint, lalu menyisipkan tepat sekali', () => {
		loadDeferredFonts();
		emitPaint('first-paint');
		expect(appended).toBe(0);

		emitPaint('first-contentful-paint');
		expect(appended).toBe(1);

		vi.advanceTimersByTime(3000);
		emitPaint('first-contentful-paint');
		expect(appended).toBe(1);
	});

	it('tetap menyisipkan setelah 3 detik bila event paint tidak pernah datang', () => {
		loadDeferredFonts();
		vi.advanceTimersByTime(2999);
		expect(appended).toBe(0);
		vi.advanceTimersByTime(1);
		expect(appended).toBe(1);
	});

	it('tanpa Paint Timing API: menyisipkan setelah dua frame', () => {
		vi.stubGlobal('PerformanceObserver', undefined);
		loadDeferredFonts();
		expect(appended).toBe(0);

		rafCallbacks.shift()?.();
		expect(appended).toBe(0);
		rafCallbacks.shift()?.();
		expect(appended).toBe(1);
	});
});
