import { loadPdfLib } from "@/utils/shared/pdfLib";
import {
	assertFileCount,
	assertFileSize,
	assertPdfPageCount,
	assertTotalPageCount,
} from "@/utils/shared/limits";

export { downloadBlob } from "@/utils/shared/download";

export async function combinePDFs(files: File[]): Promise<Blob> {
	assertFileCount(files.length);
	const { PDFDocument } = await loadPdfLib();
	const mergedPdf = await PDFDocument.create();
	let totalPages = 0;

	for (const file of files) {
		assertFileSize(file);
		const arrayBuffer = await file.arrayBuffer();
		const pdf = await PDFDocument.load(arrayBuffer, {
			updateMetadata: false,
		});
		const pageCount = pdf.getPageCount();
		assertPdfPageCount(pageCount, file.name);
		totalPages += pageCount;
		assertTotalPageCount(totalPages);
		const copiedPages = await mergedPdf.copyPages(
			pdf,
			pdf.getPageIndices()
		);
		copiedPages.forEach((page) => mergedPdf.addPage(page));
	}

	const mergedBytes = await mergedPdf.save();
	return new Blob([mergedBytes as unknown as BlobPart], { type: "application/pdf" });
}
