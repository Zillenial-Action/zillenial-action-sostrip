// Animasi masuk saat elemen [data-reveal] terlihat di layar. Gayanya di layouts/Layout.astro.

export function setupMotionReveal(): void {
	const items = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
	if (!items.length) return;

	const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (prefersReducedMotion || !('IntersectionObserver' in window)) {
		items.forEach((item) => item.classList.add('is-visible'));
		return;
	}

	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				entry.target.classList.add('is-visible');
				observer.unobserve(entry.target);
			});
		},
		{ rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
	);

	items.forEach((item) => observer.observe(item));
}
