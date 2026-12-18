import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import * as realPdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InputLimitError, MAX_PDF_PAGES_PER_FILE } from "@/utils/shared/limits";

vi.mock("@/utils/shared/pdfjs", () => ({
	loadPdfJs: vi.fn(),
}));

import { loadPdfJs } from "@/utils/shared/pdfjs";
import {
	applyRedactionRects,
	countRedactions,
	finalizeRedactedPdf,
	getRedactedFileName,
	redactPdf,
	type RedactionRect,
} from "./redaction";

/** Smallest valid 1×1 JPEG so pdf-lib can embed it without a real canvas. */
const TINY_JPEG = new Uint8Array(
	Buffer.from(
		"/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
		"base64",
	),
);

function installFakeDom() {
	const fillRects: Array<[number, number, number, number]> = [];
	const ctx = {
		fillStyle: "",
		save: vi.fn(),
		restore: vi.fn(),
		fillRect: (x: number, y: number, width: number, height: number) => {
			fillRects.push([x, y, width, height]);
		},
	};
	const canvas = {
		width: 0,
		height: 0,
		getContext: () => ctx,
		toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
			cb(
				new Blob([TINY_JPEG as unknown as BlobPart], {
					type: type ?? "image/jpeg",
				}),
			);
		},
	};
	vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
	vi.stubGlobal("window", {
		setTimeout: (fn: () => void) => setTimeout(fn, 0),
	});
	return { fillRects };
}

function stubPdfJs(pageCount: number) {
	const pdfDoc = {
		numPages: pageCount,
		getPage: vi.fn(async () => ({
			getViewport: ({ scale }: { scale: number }) => ({
				width: 595 * scale,
				height: 842 * scale,
			}),
			render: () => ({ promise: Promise.resolve() }),
			cleanup: () => {},
		})),
		destroy: vi.fn(async () => {}),
	};
	vi.mocked(loadPdfJs).mockResolvedValue({
		getDocument: vi.fn(() => ({
			promise: Promise.resolve(pdfDoc),
		})),
	} as unknown as Awaited<ReturnType<typeof loadPdfJs>>);
	return pdfDoc;
}

async function makeSourcePdf(
	options: {
		pages?: number;
		text?: string;
		title?: string;
		author?: string;
	} = {},
): Promise<Blob> {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const pages = options.pages ?? 1;
	for (let i = 0; i < pages; i++) {
		const page = pdf.addPage([595, 842]);
		if (i === 0 && options.text) {
			page.drawText(options.text, { x: 50, y: 700, size: 14, font });
		}
	}
	if (options.title) pdf.setTitle(options.title);
	if (options.author) pdf.setAuthor(options.author);
	const bytes = await pdf.save();
	return new Blob([bytes as unknown as BlobPart], {
		type: "application/pdf",
	});
}

async function extractText(bytes: Uint8Array): Promise<string[]> {
	// pdf.js takes ownership of (detaches) the buffer it is given, so pass a copy.
	const loadingTask = realPdfjs.getDocument({
		data: bytes.slice(),
		isEvalSupported: false,
		verbosity: 0,
	});
	const pdf = await loadingTask.promise;
	try {
		const pages: string[] = [];
		for (let n = 1; n <= pdf.numPages; n++) {
			const page = await pdf.getPage(n);
			const content = await page.getTextContent();
			pages.push(
				content.items
					.map((item) => ("str" in item ? item.str : ""))
					.join(""),
			);
		}
		return pages;
	} finally {
		await pdf.destroy();
	}
}

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("applyRedactionRects", () => {
	function fakeCtx() {
		const calls: Array<[number, number, number, number]> = [];
		const ctx = {
			save: vi.fn(),
			restore: vi.fn(),
			fillRect: (x: number, y: number, w: number, h: number) => {
				calls.push([x, y, w, h]);
			},
		} as unknown as CanvasRenderingContext2D;
		return { ctx, calls };
	}

	it("rounds edges outwards so anti-aliased edge pixels are covered", () => {
		const { ctx, calls } = fakeCtx();
		applyRedactionRects(
			ctx,
			[{ id: "a", x: 0.101, y: 0.101, width: 0.1, height: 0.1 }],
			100,
			100,
		);
		// floor(10.1)=10 .. ceil(20.1)=21 → 11 px wide/tall
		expect(calls).toEqual([[10, 10, 11, 11]]);
	});

	it("clamps rectangles to the canvas bounds", () => {
		const { ctx, calls } = fakeCtx();
		applyRedactionRects(
			ctx,
			[{ id: "a", x: -0.5, y: -0.5, width: 2, height: 2 }],
			100,
			100,
		);
		expect(calls).toEqual([[0, 0, 100, 100]]);
	});

	it("ignores zero or negative sized rectangles", () => {
		const { ctx, calls } = fakeCtx();
		applyRedactionRects(
			ctx,
			[
				{ id: "a", x: 0.1, y: 0.1, width: 0, height: 0.2 },
				{ id: "b", x: 0.1, y: 0.1, width: 0.2, height: -0.1 },
			],
			100,
			100,
		);
		expect(calls).toHaveLength(0);
	});
});

describe("redaction helpers", () => {
	it("counts boxes across pages", () => {
		const rect: RedactionRect = {
			id: "a",
			x: 0,
			y: 0,
			width: 0.1,
			height: 0.1,
		};
		expect(
			countRedactions([[rect, { ...rect, id: "b" }], [], [rect]]),
		).toBe(3);
	});

	it("builds the redacted filename safely", () => {
		expect(getRedactedFileName("report.PDF")).toBe("report-redacted.pdf");
		expect(getRedactedFileName("a.b.pdf")).toBe("a.b-redacted.pdf");
		expect(getRedactedFileName("   ")).toBe("document-redacted.pdf");
	});
});

describe("finalizeRedactedPdf", () => {
	it("wipes identifying metadata and stamps the tool name", async () => {
		const pdf = await PDFDocument.create();
		pdf.addPage([200, 200]);
		pdf.setTitle("Secret title");
		pdf.setAuthor("Bob");
		pdf.setSubject("Sensitive");
		pdf.setKeywords(["confidential"]);
		pdf.setCreator("Other tool");
		pdf.setProducer("Other tool");

		finalizeRedactedPdf(pdf, new Date("2026-01-02T03:04:05Z"));
		const bytes = await pdf.save();
		// updateMetadata:false so loading does not rewrite Producer in memory.
		const loaded = await PDFDocument.load(bytes, { updateMetadata: false });

		expect(loaded.getTitle() ?? "").toBe("");
		expect(loaded.getAuthor() ?? "").toBe("");
		expect(loaded.getSubject() ?? "").toBe("");
		expect(loaded.getKeywords() ?? "").toBe("");
		expect(loaded.getCreator()).toBe("Safetools PDF Redactor");
		expect(loaded.getProducer()).toBe("Safetools PDF Redactor");
	});
});

describe("redactPdf", () => {
	it("rejects unsupported output quality before touching the document", async () => {
		const source = await makeSourcePdf();
		await expect(
			redactPdf(source, [], { dpi: 96 as never }),
		).rejects.toThrow(/Unsupported output quality/i);
		expect(loadPdfJs).not.toHaveBeenCalled();
	});

	it("rejects PDFs above the page limit and destroys the loaded document", async () => {
		installFakeDom();
		const pdfDoc = stubPdfJs(MAX_PDF_PAGES_PER_FILE + 1);
		const source = await makeSourcePdf();

		await expect(redactPdf(source, [], { dpi: 150 })).rejects.toThrow(
			InputLimitError,
		);
		expect(pdfDoc.destroy).toHaveBeenCalled();
	});

	it("produces a flattened PDF with no extractable text and no source metadata", async () => {
		const { fillRects } = installFakeDom();
		const pdfDoc = stubPdfJs(2);
		const source = await makeSourcePdf({
			pages: 2,
			text: "TOPSECRET-12345",
			title: "Confidential Report",
			author: "Alice",
		});

		// Sanity check: the source really contains the text we expect to vanish.
		const sourceBytes = new Uint8Array(await source.arrayBuffer());
		const sourceText = await extractText(sourceBytes);
		expect(sourceText[0]).toContain("TOPSECRET-12345");

		const result = await redactPdf(
			source,
			[[{ id: "r1", x: 0.1, y: 0.1, width: 0.2, height: 0.1 }], []],
			{ dpi: 200 },
		);

		expect(result.pageCount).toBe(2);
		expect(result.boxCount).toBe(1);
		expect(pdfDoc.getPage).toHaveBeenCalledTimes(2);
		expect(pdfDoc.destroy).toHaveBeenCalledTimes(1);

		// The black box is painted on the rendered page image with outward rounding.
		const pageWidth = Math.round(595 * (200 / 72));
		const pageHeight = Math.round(842 * (200 / 72));
		expect(fillRects).toHaveLength(1);
		const [x, y, w, h] = fillRects[0];
		expect(x).toBe(Math.floor(0.1 * pageWidth));
		expect(y).toBe(Math.floor(0.1 * pageHeight));
		expect(x + w).toBe(Math.ceil(0.3 * pageWidth));
		expect(y + h).toBe(Math.ceil(0.2 * pageHeight));

		// The output contains only page images: no text objects, no source strings.
		const outputBytes = new Uint8Array(await result.blob.arrayBuffer());
		const raw = Buffer.from(outputBytes).toString("latin1");
		expect(raw).not.toContain("TOPSECRET-12345");
		expect(raw).not.toContain("Confidential Report");
		expect(raw).not.toContain("Alice");

		const outputText = await extractText(outputBytes);
		expect(outputText).toEqual(["", ""]);

		// Metadata is wiped; only the tool signature remains.
		const outputPdf = await PDFDocument.load(outputBytes, {
			updateMetadata: false,
		});
		expect(outputPdf.getTitle() ?? "").toBe("");
		expect(outputPdf.getAuthor() ?? "").toBe("");
		expect(outputPdf.getSubject() ?? "").toBe("");
		expect(outputPdf.getKeywords() ?? "").toBe("");
		expect(outputPdf.getCreator()).toBe("Safetools PDF Redactor");
		expect(outputPdf.getProducer()).toBe("Safetools PDF Redactor");
	});

	it("applies each page's own boxes to that page only", async () => {
		const { fillRects } = installFakeDom();
		stubPdfJs(2);
		const source = await makeSourcePdf({ pages: 2 });

		const result = await redactPdf(
			source,
			[
				[{ id: "a", x: 0.1, y: 0.1, width: 0.1, height: 0.1 }],
				[{ id: "b", x: 0.5, y: 0.5, width: 0.2, height: 0.2 }],
			],
			{ dpi: 150 },
		);

		expect(result.boxCount).toBe(2);
		expect(fillRects).toHaveLength(2);
		const pageWidth = Math.round(595 * (150 / 72));
		expect(fillRects[0][0]).toBe(Math.floor(0.1 * pageWidth));
		expect(fillRects[1][0]).toBe(Math.floor(0.5 * pageWidth));
	});
});
