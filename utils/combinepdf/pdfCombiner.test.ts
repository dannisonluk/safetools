import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import {
	InputLimitError,
	MAX_FILES_PER_TOOL,
	MAX_PDF_PAGES_PER_FILE,
	MAX_TOTAL_PDF_PAGES,
} from "@/utils/shared/limits";
import { combinePDFs } from "./pdfCombiner";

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

async function pageCountOf(blob: Blob): Promise<number> {
	const bytes = await blob.arrayBuffer();
	const pdf = await PDFDocument.load(bytes);
	return pdf.getPageCount();
}

describe("combinePDFs", () => {
	it("merges pages from multiple PDFs", async () => {
		const a = await makePdfFile("a.pdf", 2);
		const b = await makePdfFile("b.pdf", 3);
		const merged = await combinePDFs([a, b]);
		expect(await pageCountOf(merged)).toBe(5);
	});

	it("rejects a single PDF above the per-file page limit", async () => {
		const big = await makePdfFile("big.pdf", MAX_PDF_PAGES_PER_FILE + 1);
		await expect(combinePDFs([big])).rejects.toThrow(InputLimitError);
		await expect(combinePDFs([big])).rejects.toThrow(/big\.pdf/);
	});

	it("rejects output above the total page limit", async () => {
		const half = await makePdfFile("half.pdf", MAX_PDF_PAGES_PER_FILE);
		const extra = await makePdfFile("extra.pdf", 1);
		await expect(
			combinePDFs([
				half,
				await makePdfFile("half2.pdf", MAX_PDF_PAGES_PER_FILE),
				extra,
			])
		).rejects.toThrow(InputLimitError);
	});

	it("rejects too many files before parsing them", async () => {
		const files = await Promise.all(
			Array.from({ length: MAX_FILES_PER_TOOL + 1 }, (_, i) =>
				makePdfFile(`f${i}.pdf`, 1)
			)
		);
		await expect(combinePDFs(files)).rejects.toThrow(InputLimitError);
	});

	it("sanity: the total page limit is at least one per-file limit", () => {
		expect(MAX_TOTAL_PDF_PAGES).toBeGreaterThanOrEqual(
			MAX_PDF_PAGES_PER_FILE
		);
	});
});
