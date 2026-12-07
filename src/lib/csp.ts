// Content-Security-Policy situs ini, disusun saat build dari konfigurasi env.
//
// Situs tidak punya skrip inline maupun atribut event (onclick, dst.), jadi script-src tidak
// memakai 'unsafe-inline': skrip yang berhasil disisipkan lewat celah XSS tidak akan dijalankan.
// Style masih mengizinkan inline karena markup memakai atribut `style`.
//
// `frame-ancestors` tidak berlaku lewat <meta>, jadi perlindungan clickjacking dikirim sebagai
// header HTTP (lihat Caddyfile).

export interface CspOptions {
	/** Origin backend API, mis. "https://zillenialaction.id". */
	backendOrigin?: string;
	metaPixel?: boolean;
	tiktokPixel?: boolean;
	/** Mode `astro dev`: Vite menyisipkan skrip inline dan memakai websocket untuk HMR. */
	dev?: boolean;
}

const join = (...parts: Array<string | false | undefined>): string => parts.filter(Boolean).join(' ');

export function buildCsp(options: CspOptions = {}): string {
	const { backendOrigin = '', metaPixel = false, tiktokPixel = false, dev = false } = options;

	const directives: Record<string, string> = {
		'default-src': "'self'",
		'script-src': join(
			"'self'",
			dev && "'unsafe-inline'",
			metaPixel && 'https://connect.facebook.net',
			tiktokPixel && 'https://analytics.tiktok.com',
		),
		// Font (termasuk ikon) di-host sendiri di /_astro/, jadi tidak perlu Google Fonts.
		'style-src': "'self' 'unsafe-inline'",
		'font-src': "'self'",
		'img-src': "'self' data: https:",
		'connect-src': join(
			"'self'",
			dev && 'ws: wss:',
			backendOrigin,
			// fbevents.js juga mengirim ke gateway Conversions API milik Meta.
			metaPixel && 'https://www.facebook.com https://connect.facebook.net https://*.conversionsapigateway.com',
			// events.js TikTok melengkapi data lewat analytics-ipv6.tiktokw.us.
			tiktokPixel && 'https://analytics.tiktok.com https://*.tiktok.com https://*.tiktokw.us',
		),
		'frame-src': "'none'",
		'object-src': "'none'",
		'base-uri': "'self'",
		'form-action': "'self'",
	};

	return Object.entries(directives)
		.map(([name, value]) => `${name} ${value}`)
		.join('; ');
}
