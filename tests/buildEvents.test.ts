import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchEventsForBuild } from '../src/lib/buildEvents';

const page = (slugs: string[], lastPage = 1) =>
	new Response(JSON.stringify({ data: slugs.map((slug) => ({ slug })), meta: { last_page: lastPage } }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('fetch', fetchMock);
	vi.stubEnv('PUBLIC_BACKEND_URL', 'https://backend.test');
	vi.stubEnv('DEV', false);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	fetchMock.mockReset();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const run = async () => {
	const result = fetchEventsForBuild().then((events) => events.map((event) => event.slug), (error: Error) => error.message);
	await vi.runAllTimersAsync();
	return result;
};

describe('fetchEventsForBuild', () => {
	it('menunggu backend yang sedang berganti versi tanpa menggandakan event', async () => {
		fetchMock
			.mockResolvedValueOnce(page(['a'], 2))
			.mockResolvedValueOnce(new Response('', { status: 502 }))
			.mockRejectedValueOnce(new TypeError('fetch failed'))
			.mockResolvedValueOnce(page(['b'], 2));

		expect(await run()).toEqual(['a', 'b']);
	});

	it('menggagalkan build bila backend tetap tidak menjawab', async () => {
		fetchMock.mockImplementation(async () => new Response('', { status: 502 }));

		expect(await run()).toContain('HTTP 502');
		expect(fetchMock).toHaveBeenCalledTimes(6);
	});

	it('tidak menahan astro dev saat backend mati', async () => {
		vi.stubEnv('DEV', true);
		fetchMock.mockRejectedValue(new TypeError('fetch failed'));

		expect(await run()).toEqual([]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('tidak menahan build saat backend lokal mati atau alamatnya kosong', async () => {
		fetchMock.mockRejectedValue(new TypeError('fetch failed'));

		vi.stubEnv('PUBLIC_BACKEND_URL', 'http://localhost:8000');
		expect(await run()).toEqual([]);
		expect(fetchMock).toHaveBeenCalledTimes(1);

		vi.stubEnv('PUBLIC_BACKEND_URL', '');
		expect(await run()).toEqual([]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
