// Aktifkan web font yang ditunda oleh src/integrations/deferWebFontFaces.ts, tepat setelah halaman
// pertama kali tampil (first contentful paint). Sebelum itu teks memakai font cadangan.

const SELECTOR = 'template[data-deferred-fonts]';
// Batas tunggu bila event paint tidak pernah datang (mis. tab dibuka di latar belakang).
const MAX_WAIT_MS = 3000;

export function loadDeferredFonts(): void {
	const template = document.querySelector<HTMLTemplateElement>(SELECTOR);
	if (!template) return;

	let done = false;
	const inject = () => {
		if (done) return;
		done = true;
		document.head.appendChild(template.content.cloneNode(true));
		template.remove();
	};

	if (performance.getEntriesByName('first-contentful-paint').length > 0) {
		inject();
		return;
	}
	if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('paint')) {
		// Tanpa Paint Timing API: tunggu dua frame, yaitu setelah tampilan pertama.
		requestAnimationFrame(() => requestAnimationFrame(inject));
		return;
	}

	const observer = new PerformanceObserver((list) => {
		if (!list.getEntriesByName('first-contentful-paint').length) return;
		observer.disconnect();
		inject();
	});
	observer.observe({ type: 'paint', buffered: true });
	setTimeout(() => {
		observer.disconnect();
		inject();
	}, MAX_WAIT_MS);
}
