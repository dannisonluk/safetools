import { PDFDocument, PageSizes } from "@cantoo/pdf-lib";
import {
	assertFileCount,
	assertFileSize,
	assertImageDimensions,
	assertPdfPageCount,
	assertTotalPageCount,
} from "@/utils/shared/limits";
import { isImageFile, isPdfFile } from "@/utils/shared/fileTypes";

export type ImagePageSize = "a4" | "original";

export {
	isImageFile,
	isPdfFile,
	isSupportedFile,
} from "@/utils/shared/fileTypes";

async function loadImageToCanvas(
	file: File
): Promise<{ bytes: Uint8Array; format: "jpeg" | "png" }> {
	const isJpeg =
		file.type === "image/jpeg" ||
		file.type === "image/jpg" ||
		/\.jpe?g$/i.test(file.name);

	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		throw new Error("Canvas 2D context is not available.");
	}

	if (typeof createImageBitmap === "function") {
		const bitmap = await createImageBitmap(file);
		try {
			assertImageDimensions(bitmap.width, bitmap.height, file.name);
			canvas.width = bitmap.width;
			canvas.height = bitmap.height;
			if (isJpeg) {
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			ctx.drawImage(bitmap, 0, 0);
		} finally {
			bitmap.close();
		}
	} else {
		const url = URL.createObjectURL(file);
		try {
			const img = await new Promise<HTMLImageElement>((resolve, reject) => {
				const el = new Image();
				el.onload = () => resolve(el);
				el.onerror = () =>
					reject(new Error(`Failed to load image: ${file.name}`));
				el.src = url;
			});
			assertImageDimensions(
				img.naturalWidth || img.width,
				img.naturalHeight || img.height,
				file.name
			);
			canvas.width = img.naturalWidth || img.width;
			canvas.height = img.naturalHeight || img.height;
			if (isJpeg) {
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			ctx.drawImage(img, 0, 0);
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	const outputFormat = isJpeg ? "jpeg" : "png";
	const mimeType = isJpeg ? "image/jpeg" : "image/png";
	const blob = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(b) => {
				if (b) resolve(b);
				else reject(new Error(`Failed to encode image: ${file.name}`));
			},
			mimeType,
			isJpeg ? 0.92 : undefined
		);
	});

	const arrayBuffer = await blob.arrayBuffer();
	return { bytes: new Uint8Array(arrayBuffer), format: outputFormat };
}

export async function combineEverythingToPdf(
	files: File[],
	imagePageSize: ImagePageSize = "a4"
): Promise<Blob> {
	assertFileCount(files.length);
	const mergedPdf = await PDFDocument.create();
	let totalPages = 0;

	for (const file of files) {
		assertFileSize(file);
		if (isPdfFile(file)) {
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
		} else if (isImageFile(file)) {
			totalPages += 1;
			assertTotalPageCount(totalPages);
			const { bytes, format } = await loadImageToCanvas(file);
			const embeddedImage =
				format === "jpeg"
					? await mergedPdf.embedJpg(bytes)
					: await mergedPdf.embedPng(bytes);

			const imgWidth = embeddedImage.width;
			const imgHeight = embeddedImage.height;

			if (imagePageSize === "original") {
				const page = mergedPdf.addPage([imgWidth, imgHeight]);
				page.drawImage(embeddedImage, {
					x: 0,
					y: 0,
					width: imgWidth,
					height: imgHeight,
				});
			} else {
				const [pageWidth, pageHeight] = PageSizes.A4;
				const margin = 20;
				const maxWidth = pageWidth - margin * 2;
				const maxHeight = pageHeight - margin * 2;
				const scale = Math.min(maxWidth / imgWidth, maxHeight / imgHeight);
				const drawWidth = imgWidth * scale;
				const drawHeight = imgHeight * scale;
				const x = (pageWidth - drawWidth) / 2;
				const y = (pageHeight - drawHeight) / 2;

				const page = mergedPdf.addPage([pageWidth, pageHeight]);
				page.drawImage(embeddedImage, {
					x,
					y,
					width: drawWidth,
					height: drawHeight,
				});
			}
		}
	}

	const mergedBytes = await mergedPdf.save();
	return new Blob([mergedBytes as unknown as BlobPart], {
		type: "application/pdf",
	});
}

export function downloadBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 2000);
}
