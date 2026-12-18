/**
 * Shared concurrency gate for page thumbnail rendering. Large PDFs can have
 * hundreds of thumbnails; rendering them all at once would choke the main
 * thread, so only a couple of pdf.js render tasks run at any time.
 */
const MAX_CONCURRENT_RENDERS = 2;

let activeRenders = 0;
const waitQueue: Array<() => void> = [];

export function acquireRenderSlot(): Promise<void> {
	if (activeRenders < MAX_CONCURRENT_RENDERS) {
		activeRenders += 1;
		return Promise.resolve();
	}
	return new Promise((resolve) => {
		waitQueue.push(() => {
			activeRenders += 1;
			resolve();
		});
	});
}

export function releaseRenderSlot(): void {
	activeRenders = Math.max(0, activeRenders - 1);
	const next = waitQueue.shift();
	if (next) next();
}

/** Target CSS width for a rendered thumbnail (rendered at device pixel ratio). */
export const THUMBNAIL_CSS_WIDTH = 200;
