import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import {
	InputLimitError,
	MAX_FILES_PER_TOOL,
	MAX_PDF_PAGES_PER_FILE,
} from "@/utils/shared/limits";
import {
	combineEverythingToPdf,
	isImageFile,
	isPdfFile,
	isSupportedFile,
} from "./converter";

function fileOf(name: string, type: string): File {
	return new File([new Uint8Array([1, 2, 3])], name, { type });
}

async function makePdfFile(name: string, pages: number): Promise<File> {
	const pdf = await PDFDocument.create();
	for (let i = 0; i < pages; i++) {
		pdf.addPage([200, 200]);
	}
	const bytes = await pdf.save();
	return new File([bytes as unknown as BlobPart], name, {
		type: "application/pdf",
	});
}

describe("file type detection", () => {
	it("detects PDFs by MIME type or extension", () => {
		expect(isPdfFile(fileOf("a.pdf", "application/octet-stream"))).toBe(true);
		expect(isPdfFile(fileOf("a.bin", "application/pdf"))).toBe(true);
		expect(isPdfFile(fileOf("a.png", "image/png"))).toBe(false);
	});

	it("detects images by MIME type or extension", () => {
		expect(isImageFile(fileOf("a.webp", ""))).toBe(true);
		expect(isImageFile(fileOf("a.svg", ""))).toBe(true);
		expect(isImageFile(fileOf("a.txt", "text/plain"))).toBe(false);
	});

	it("accepts PDFs and images only", () => {
		expect(isSupportedFile(fileOf("a.pdf", "application/pdf"))).toBe(true);
		expect(isSupportedFile(fileOf("a.jpg", "image/jpeg"))).toBe(true);
		expect(isSupportedFile(fileOf("a.zip", "application/zip"))).toBe(false);
	});
});

describe("combineEverythingToPdf limits", () => {
	it("merges PDF-only input without touching the DOM", async () => {
		const a = await makePdfFile("a.pdf", 2);
		const b = await makePdfFile("b.pdf", 1);
		const out = await combineEverythingToPdf([a, b]);
		const bytes = await out.arrayBuffer();
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getPageCount()).toBe(3);
	});

	it("rejects a PDF above the per-file page limit", async () => {
		const big = await makePdfFile("big.pdf", MAX_PDF_PAGES_PER_FILE + 1);
		await expect(combineEverythingToPdf([big])).rejects.toThrow(
			InputLimitError
		);
	});

	it("rejects too many files", async () => {
		const files = await Promise.all(
			Array.from({ length: MAX_FILES_PER_TOOL + 1 }, (_, i) =>
				makePdfFile(`f${i}.pdf`, 1)
			)
		);
		await expect(combineEverythingToPdf(files)).rejects.toThrow(
			InputLimitError
		);
	});
});
