"use client";

import React, {
	useState,
	useCallback,
	useRef,
	useEffect,
	useMemo,
	ChangeEvent,
	DragEvent,
} from "react";
import { motion } from "framer-motion";
import {
	Download,
	FilePlus2,
	FileText,
	Loader2,
	Scissors,
	Shield,
	X,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

import {
	downloadBlob,
	EncryptedPdfError,
	extractPages,
	formatFileSize,
	getSlicedFileName,
	isPdfFile,
	parsePageRanges,
} from "@/utils/pdfslicer/pdfSlicer";
import { loadPdfJs } from "@/utils/pdfslicer/pdfjs";
import {
	assertFileSize,
	assertPdfPageCount,
	InputLimitError,
} from "@/utils/shared/limits";
import PageThumbnail from "./PageThumbnail";

export default function PdfSlicerPage() {
	const [file, setFile] = useState<File | null>(null);
	const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
	const [pageCount, setPageCount] = useState(0);
	const [selected, setSelected] = useState<Set<number>>(new Set());
	const [rangeInput, setRangeInput] = useState("");
	const [rangeError, setRangeError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [processing, setProcessing] = useState(false);
	const [dragActive, setDragActive] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const loadTokenRef = useRef(0);
	const pdfDocRef = useRef<PDFDocumentProxy | null>(null);

	// Destroy the active pdf.js document when the page unmounts.
	useEffect(() => {
		return () => {
			loadTokenRef.current += 1;
			const doc = pdfDocRef.current;
			pdfDocRef.current = null;
			if (doc) void doc.destroy();
		};
	}, []);

	const loadFile = useCallback(async (candidate: File) => {
		if (!isPdfFile(candidate)) {
			setError("That file is not a PDF. Please choose a .pdf file.");
			return;
		}

		try {
			assertFileSize(candidate);
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "This file is too large to process."
			);
			return;
		}

		const token = ++loadTokenRef.current;
		setError(null);
		setRangeError(null);
		setRangeInput("");
		setSelected(new Set());

		const previous = pdfDocRef.current;
		pdfDocRef.current = null;
		setPdfDoc(null);
		setFile(null);
		setPageCount(0);
		if (previous) void previous.destroy();

		setLoading(true);
		try {
			const buffer = await candidate.arrayBuffer();
			const pdfjs = await loadPdfJs();
			const loadingTask = pdfjs.getDocument({
				data: new Uint8Array(buffer),
				isEvalSupported: false,
			});
			const doc = await loadingTask.promise;

			if (token !== loadTokenRef.current) {
				void doc.destroy();
				return;
			}

			const count = doc.numPages;
			try {
				assertPdfPageCount(count, candidate.name);
			} catch (err) {
				void doc.destroy();
				setError(
					err instanceof Error
						? err.message
						: "This PDF has too many pages to process."
				);
				return;
			}

			pdfDocRef.current = doc;
			setPdfDoc(doc);
			setFile(candidate);
			setPageCount(count);
			setSelected(new Set(Array.from({ length: count }, (_, i) => i)));
		} catch (err) {
			if (token !== loadTokenRef.current) return;
			console.error("Failed to read PDF:", err);
			const name = (err as { name?: string } | null)?.name;
			if (name === "PasswordException") {
				setError(
					"This PDF is password-protected. Remove the password and try again."
				);
			} else if (name === "InvalidPDFException") {
				setError("This file is damaged or is not a valid PDF.");
			} else if (err instanceof InputLimitError) {
				setError(err.message);
			} else {
				setError(
					"Could not read this PDF. Make sure it is not corrupted and try again."
				);
			}
		} finally {
			if (token === loadTokenRef.current) setLoading(false);
		}
	}, []);

	const handleReset = useCallback(() => {
		loadTokenRef.current += 1;
		const doc = pdfDocRef.current;
		pdfDocRef.current = null;
		setPdfDoc(null);
		setFile(null);
		setPageCount(0);
		setSelected(new Set());
		setRangeInput("");
		setRangeError(null);
		setError(null);
		setLoading(false);
		if (doc) void doc.destroy();
	}, []);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const picked = e.target.files?.[0];
			e.target.value = "";
			if (picked) void loadFile(picked);
		},
		[loadFile]
	);

	const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		setDragActive(true);
	}, []);

	const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		setDragActive(true);
	}, []);

	const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		e.stopPropagation();
		if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
		setDragActive(false);
	}, []);

	const handleDrop = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			e.preventDefault();
			e.stopPropagation();
			setDragActive(false);
			const dropped = e.dataTransfer.files?.[0];
			if (dropped) void loadFile(dropped);
		},
		[loadFile]
	);

	const allIndices = useMemo(
		() => Array.from({ length: pageCount }, (_, i) => i),
		[pageCount]
	);

	const togglePage = useCallback((index: number) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(index)) next.delete(index);
			else next.add(index);
			return next;
		});
	}, []);

	const selectAll = useCallback(() => {
		setSelected(new Set(allIndices));
	}, [allIndices]);

	const clearAll = useCallback(() => {
		setSelected(new Set());
	}, []);

	const invertSelection = useCallback(() => {
		setSelected((prev) => {
			const next = new Set<number>();
			for (const index of allIndices) {
				if (!prev.has(index)) next.add(index);
			}
			return next;
		});
	}, [allIndices]);

	const applyRange = useCallback(() => {
		if (pageCount === 0) return;
		const { indices, error: rangeErr } = parsePageRanges(
			rangeInput,
			pageCount
		);
		if (rangeErr) {
			setRangeError(rangeErr);
			return;
		}
		setRangeError(null);
		setSelected(new Set(indices));
	}, [rangeInput, pageCount]);

	const handleExtract = useCallback(async () => {
		if (!file || selected.size === 0) return;
		setProcessing(true);
		setError(null);
		try {
			const indices = Array.from(selected).sort((a, b) => a - b);
			const blob = await extractPages(file, indices);
			downloadBlob(blob, getSlicedFileName(file.name));
		} catch (err) {
			console.error("Failed to extract pages:", err);
			if (err instanceof EncryptedPdfError) {
				setError(err.message);
			} else if (err instanceof InputLimitError) {
				setError(err.message);
			} else {
				setError(
					"Could not create the sliced PDF. Please try again."
				);
			}
		} finally {
			setProcessing(false);
		}
	}, [file, selected]);

	const selectedCount = selected.size;
	const outputName = file ? getSlicedFileName(file.name) : "";

	return (
		<div
			className="relative min-h-[calc(100vh-64px)] bg-black"
			onDragEnter={handleDragEnter}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
		>

			{/* Drop overlay when dragging a file anywhere over the page */}
			{dragActive && (
				<div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-4 border-brand/60 bg-brand/10">
					<div className="rounded-xl border border-brand/40 bg-black/80 px-6 py-4 text-center">
						<FilePlus2 className="mx-auto mb-2 h-8 w-8 text-brand" />
						<p className="font-medium text-white">
							{pdfDoc
								? "Drop to replace the current PDF"
								: "Drop your PDF here"}
						</p>
					</div>
				</div>
			)}

			<input
				ref={fileInputRef}
				type="file"
				accept="application/pdf,.pdf"
				onChange={handleFileSelect}
				className="hidden"
			/>

			<div className="relative mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
				{/* Header */}
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="mb-8"
				>
					<h1 className="mb-2 text-4xl font-bold text-white">
						PDF Slicer
					</h1>
					<p className="text-gray-400">
						Keep only the pages you want — everything else is cut
						out. Every kept page stays complete, at its original
						size and quality.
					</p>
				</motion.div>

				{/* Privacy Badge */}
				<motion.div
					initial={{ opacity: 0, scale: 0.9 }}
					animate={{ opacity: 1, scale: 1 }}
					className="mb-6 inline-flex items-center rounded-xl border border-brand/20 bg-brand/10 px-4 py-2"
				>
					<Shield className="mr-2 h-4 w-4 text-brand" />
					<span className="text-sm text-gray-200">
						Processing locally • No uploads • No AI training
					</span>
				</motion.div>

				{/* Error Banner */}
				{error && (
					<div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
						<span className="flex-1">{error}</span>
						<button
							type="button"
							onClick={() => setError(null)}
							aria-label="Dismiss error"
							className="text-red-300/70 transition-colors hover:text-red-200"
						>
							<X className="h-4 w-4" />
						</button>
					</div>
				)}

				{/* Upload Section */}
				{!pdfDoc && (
					<div
						className={`rounded-xl border-2 border-dashed p-8 text-center transition-all ${
							dragActive
								? "border-brand bg-brand/10"
								: "border-white/20 hover:border-brand/50"
						}`}
					>
						{loading ? (
							<>
								<Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-brand" />
								<p className="text-white">Reading PDF…</p>
								<p className="mt-1 text-sm text-gray-400">
									Pages are loaded right in your browser
								</p>
							</>
						) : (
							<>
								<Scissors className="mx-auto mb-4 h-12 w-12 text-gray-400" />
								<p className="mb-2 text-white">
									Drag &amp; drop a PDF file here
								</p>
								<p className="mb-4 text-sm text-gray-400">
									or
								</p>
								<button
									type="button"
									onClick={() =>
										fileInputRef.current?.click()
									}
									className="rounded-lg bg-brand px-6 py-2 font-medium text-white transition-colors hover:bg-brand/90"
								>
									Browse Files
								</button>
								<p className="mt-4 text-xs text-gray-400">
									PDFs that open without a password but carry
									copy or print restrictions are decrypted in
									your browser so their pages can be
									extracted. Only process documents you have
									the right to edit.
								</p>
							</>
						)}
					</div>
				)}

				{pdfDoc && file && (
					<>
						{/* File summary */}
						<motion.div
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
						>
							<div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand">
								<FileText className="h-5 w-5 text-white" />
							</div>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-white">
									{file.name}
								</p>
								<p className="text-xs text-gray-400">
									{formatFileSize(file.size)} • {pageCount}{" "}
									page{pageCount === 1 ? "" : "s"}
								</p>
							</div>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() =>
										fileInputRef.current?.click()
									}
									className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white"
								>
									Change PDF
								</button>
								<button
									type="button"
									onClick={handleReset}
									aria-label="Remove PDF"
									className="rounded-lg border border-white/15 p-1.5 text-gray-400 transition-colors hover:border-red-500/50 hover:text-red-400"
								>
									<X className="h-4 w-4" />
								</button>
							</div>
						</motion.div>

						{/* Range + selection controls */}
						<div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4">
							<div className="flex flex-col gap-3 lg:flex-row lg:items-center">
								<label
									htmlFor="page-range"
									className="whitespace-nowrap text-sm font-medium text-white"
								>
									Keep pages
								</label>
								<div className="flex flex-1 gap-2">
									<input
										id="page-range"
										type="text"
										value={rangeInput}
										onChange={(e) => {
											setRangeInput(e.target.value);
											if (rangeError)
												setRangeError(null);
										}}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												applyRange();
											}
										}}
										placeholder="e.g. 1-3, 5, 8-10, 12-"
										className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white placeholder-gray-400 transition-colors focus:border-brand"
									/>
									<button
										type="button"
										onClick={applyRange}
										className="rounded-lg bg-brand/90 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand"
									>
										Select
									</button>
								</div>
								<div className="flex items-center gap-2">
									<button
										type="button"
										onClick={selectAll}
										className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white"
									>
										Select all
									</button>
									<button
										type="button"
										onClick={invertSelection}
										className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white"
									>
										Invert
									</button>
									<button
										type="button"
										onClick={clearAll}
										className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white"
									>
										Clear
									</button>
								</div>
							</div>
							{rangeError && (
								<p className="mt-2 text-xs text-red-400">
									{rangeError}
								</p>
							)}
							<p className="mt-2 text-xs text-gray-400">
								Type page numbers or ranges and press Enter.
								Applying a range replaces the current selection
								— click thumbnails below to fine-tune. Pages
								are copied as-is, never re-rendered or cropped.
							</p>
						</div>

						{/* Selection summary */}
						<div className="mb-3 mt-6 flex items-center justify-between gap-3">
							<p className="text-sm text-gray-400">
								<span className="font-semibold text-white">
									{selectedCount}
								</span>{" "}
								of {pageCount} page
								{pageCount === 1 ? "" : "s"} kept
							</p>
							<p className="hidden text-xs text-gray-400 sm:block">
								Click a page to keep or cut it • kept pages
								stay in original order
							</p>
						</div>

						{/* Page grid */}
						<div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
							{allIndices.map((index) => (
								<PageThumbnail
									key={index}
									pdfDoc={pdfDoc}
									pageNumber={index + 1}
									selected={selected.has(index)}
									onToggle={togglePage}
								/>
							))}
						</div>

						{/* Sticky action bar */}
						<div className="sticky bottom-4 z-20 mt-6">
							<div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/85 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
								<div className="min-w-0 text-sm">
									<p className="font-medium text-white">
										{selectedCount === 0
											? "No pages selected"
											: `${selectedCount} page${
													selectedCount === 1
														? ""
														: "s"
												} will be kept`}
									</p>
									<p className="truncate text-xs text-gray-400">
										Output: {outputName}
									</p>
								</div>
								<button
									type="button"
									onClick={handleExtract}
									disabled={
										selectedCount === 0 || processing
									}
									className="flex items-center justify-center rounded-xl bg-brand px-6 py-3 font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
								>
									{processing ? (
										<>
											<Loader2 className="mr-2 h-5 w-5 animate-spin" />
											Creating PDF…
										</>
									) : (
										<>
											<Download className="mr-2 h-5 w-5" />
											{selectedCount === 0
												? "Extract Pages"
												: `Extract ${selectedCount} Page${
														selectedCount === 1
															? ""
															: "s"
													}`}
										</>
									)}
								</button>
							</div>
						</div>
					</>
				)}

				{/* Privacy Reminder */}
				<motion.div
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ delay: 0.5 }}
					className="mt-12 text-center"
				>
					<div className="inline-flex items-center text-sm text-gray-400">
						<Shield className="mr-2 h-4 w-4" />
						All processing happens locally • Your documents never
						leave your device
					</div>
				</motion.div>
			</div>
		</div>
	);
}
