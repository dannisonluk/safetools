"use client";

import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ChangeEvent,
	type DragEvent,
} from "react";
import { motion } from "framer-motion";
import {
	CheckCircle2,
	Download,
	FileText,
	Grid3x3,
	Image as ImageIcon,
	Loader2,
	Shield,
	Square,
	Stamp,
	Type,
	Upload,
	X,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { loadPdfJs } from "@/utils/pdfslicer/pdfjs";
import { downloadBlob } from "@/utils/shared/download";
import { isPdfFile } from "@/utils/shared/fileTypes";
import {
	assertFileSize,
	assertImageDimensions,
	formatLimitBytes,
	InputLimitError,
	MAX_FILE_SIZE_BYTES,
} from "@/utils/shared/limits";
import {
	buildTextElement,
	canvasToPngBytes,
	computeWatermarkLayout,
	detectImageFormat,
	drawWatermarkOnCanvas,
	formatFileSize,
	getWatermarkedImageName,
	getWatermarkedPdfName,
	imageToPngBytes,
	inspectPdfForWatermark,
	renderWatermarkedImage,
	WatermarkError,
	watermarkPdf,
	type WatermarkImageFormat,
	type WatermarkLayoutMode,
} from "@/utils/watermark";

type SourceState =
	| {
			kind: "pdf";
			file: File;
			aspect: number;
			preview: HTMLCanvasElement;
			pageCount: number;
			encrypted: boolean;
	  }
	| {
			kind: "image";
			file: File;
			aspect: number;
			preview: HTMLCanvasElement;
			width: number;
			height: number;
			imageFormat: WatermarkImageFormat;
	  };

interface LogoState {
	bitmap: ImageBitmap;
	aspect: number;
	name: string;
}

type TextColorKey = "white" | "dark" | "brand";

const TEXT_COLORS: Array<{ key: TextColorKey; label: string; value: string }> =
	[
		{ key: "white", label: "White", value: "#ffffff" },
		{ key: "dark", label: "Dark", value: "#111111" },
		{ key: "brand", label: "Blue", value: "#0066df" },
	];

function describeError(err: unknown, fallback: string): string {
	if (err instanceof WatermarkError || err instanceof InputLimitError) {
		return err.message;
	}
	if (err instanceof Error && /password/i.test(err.message)) {
		return "This PDF needs a password to open. Remove its open password first, then add a watermark.";
	}
	return fallback;
}

function Segmented<T extends string>({
	value,
	options,
	onChange,
	label,
}: {
	value: T;
	options: Array<{ value: T; label: string; icon?: React.ReactNode }>;
	onChange: (value: T) => void;
	label: string;
}) {
	return (
		<div
			role="group"
			aria-label={label}
			className="inline-flex w-full rounded-lg border border-white/10 bg-black/40 p-1"
		>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
						value === option.value
							? "bg-brand text-white"
							: "text-gray-400 hover:text-white"
					}`}
				>
					{option.icon}
					{option.label}
				</button>
			))}
		</div>
	);
}

export default function WatermarkPage() {
	const [source, setSource] = useState<SourceState | null>(null);
	const [loading, setLoading] = useState(false);
	const [dragActive, setDragActive] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [mode, setMode] = useState<"text" | "logo">("text");
	const [text, setText] = useState("CONFIDENTIAL");
	const [textColor, setTextColor] = useState<TextColorKey>("white");
	const [logo, setLogo] = useState<LogoState | null>(null);
	const [logoError, setLogoError] = useState<string | null>(null);
	const [opacity, setOpacity] = useState(0.25);
	const [rotation, setRotation] = useState(-30);
	const [layoutMode, setLayoutMode] = useState<WatermarkLayoutMode>("tiled");
	const [pages, setPages] = useState<"all" | "first">("all");
	const [processing, setProcessing] = useState(false);
	const [progress, setProgress] = useState<{
		done: number;
		total: number;
	} | null>(null);
	const [result, setResult] = useState<{ blob: Blob; name: string } | null>(
		null,
	);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const logoInputRef = useRef<HTMLInputElement>(null);
	const previewCanvasRef = useRef<HTMLCanvasElement>(null);
	const loadTokenRef = useRef(0);
	const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
	const bitmapRef = useRef<ImageBitmap | null>(null);
	const logoRef = useRef<LogoState | null>(null);

	useEffect(() => {
		return () => {
			loadTokenRef.current += 1;
			if (pdfDocRef.current) void pdfDocRef.current.destroy();
			pdfDocRef.current = null;
			if (bitmapRef.current) bitmapRef.current.close();
			bitmapRef.current = null;
			if (logoRef.current) logoRef.current.bitmap.close();
			logoRef.current = null;
		};
	}, []);

	const setLogoState = useCallback((next: LogoState | null) => {
		const previous = logoRef.current;
		logoRef.current = next;
		setLogo(next);
		if (previous && previous !== next) previous.bitmap.close();
	}, []);

	const cleanupSource = useCallback(() => {
		const doc = pdfDocRef.current;
		pdfDocRef.current = null;
		if (doc) void doc.destroy();
		const bitmap = bitmapRef.current;
		bitmapRef.current = null;
		if (bitmap) bitmap.close();
		setSource(null);
	}, []);

	const loadFile = useCallback(
		async (candidate: File) => {
			setError(null);
			setResult(null);
			const token = ++loadTokenRef.current;
			cleanupSource();

			const isPdf = isPdfFile(candidate);
			const imageFormat = isPdf ? null : detectImageFormat(candidate);
			if (!isPdf && !imageFormat) {
				setError(
					"Unsupported file type. Choose a PDF, JPEG, PNG or WebP file.",
				);
				return;
			}
			try {
				assertFileSize(candidate);
			} catch (err) {
				setError(
					err instanceof Error
						? err.message
						: "This file is too large to process.",
				);
				return;
			}

			setLoading(true);
			try {
				// Documents are usually white, photos rarely are: pick a default
				// text colour that is actually visible on the loaded file.
				setTextColor(isPdf ? "dark" : "white");
				if (isPdf) {
					const info = await inspectPdfForWatermark(candidate);
					if (token !== loadTokenRef.current) return;

					const bytes = new Uint8Array(await candidate.arrayBuffer());
					const pdfjs = await loadPdfJs();
					const doc = await pdfjs.getDocument({
						data: bytes,
						isEvalSupported: false,
					}).promise;
					if (token !== loadTokenRef.current) {
						void doc.destroy();
						return;
					}
					const page = await doc.getPage(1);
					const baseViewport = page.getViewport({ scale: 1 });
					const previewWidth = 720;
					const viewport = page.getViewport({
						scale: previewWidth / baseViewport.width,
					});
					const canvas = document.createElement("canvas");
					canvas.width = Math.max(1, Math.round(viewport.width));
					canvas.height = Math.max(1, Math.round(viewport.height));
					await page.render({
						canvas,
						viewport,
						background: "#ffffff",
					}).promise;
					page.cleanup();
					if (token !== loadTokenRef.current) {
						void doc.destroy();
						return;
					}
					pdfDocRef.current = doc;
					setSource({
						kind: "pdf",
						file: candidate,
						aspect: canvas.height / canvas.width,
						preview: canvas,
						pageCount: info.pageCount,
						encrypted: info.encrypted,
					});
				} else if (imageFormat) {
					const bitmap = await createImageBitmap(candidate);
					if (token !== loadTokenRef.current) {
						bitmap.close();
						return;
					}
					try {
						assertImageDimensions(
							bitmap.width,
							bitmap.height,
							candidate.name,
						);
					} catch (err) {
						bitmap.close();
						throw err;
					}
					const previewWidth = Math.min(720, bitmap.width);
					const scale = previewWidth / bitmap.width;
					const canvas = document.createElement("canvas");
					canvas.width = Math.max(1, Math.round(bitmap.width * scale));
					canvas.height = Math.max(
						1,
						Math.round(bitmap.height * scale),
					);
					const context = canvas.getContext("2d");
					if (!context) {
						bitmap.close();
						throw new Error("Canvas 2D context is unavailable.");
					}
					if (imageFormat === "jpeg") {
						context.fillStyle = "#ffffff";
						context.fillRect(0, 0, canvas.width, canvas.height);
					}
					context.drawImage(
						bitmap,
						0,
						0,
						canvas.width,
						canvas.height,
					);
					bitmapRef.current = bitmap;
					setSource({
						kind: "image",
						file: candidate,
						aspect: canvas.height / canvas.width,
						preview: canvas,
						width: bitmap.width,
						height: bitmap.height,
						imageFormat,
					});
				}
			} catch (err) {
				if (token !== loadTokenRef.current) return;
				setSource(null);
				setError(
					describeError(
						err,
						isPdf
							? "Could not read this PDF. Make sure it is not corrupted and try again."
							: "Could not read this image. Try a JPEG, PNG or WebP file.",
					),
				);
			} finally {
				if (token === loadTokenRef.current) setLoading(false);
			}
		},
		[cleanupSource],
	);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const picked = e.target.files?.[0];
			e.target.value = "";
			if (picked) void loadFile(picked);
		},
		[loadFile],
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
		[loadFile],
	);

	const handleRemove = useCallback(() => {
		loadTokenRef.current += 1;
		cleanupSource();
		setResult(null);
		setError(null);
		setLoading(false);
		setProcessing(false);
		setProgress(null);
	}, [cleanupSource]);

	const handleLogoSelect = useCallback(
		async (e: ChangeEvent<HTMLInputElement>) => {
			const picked = e.target.files?.[0];
			e.target.value = "";
			if (!picked) return;
			setLogoError(null);
			if (!detectImageFormat(picked)) {
				setLogoError(
					"Choose a PNG, JPEG or WebP image for the logo.",
				);
				return;
			}
			try {
				assertFileSize(picked);
				const bitmap = await createImageBitmap(picked);
				try {
					assertImageDimensions(
						bitmap.width,
						bitmap.height,
						picked.name,
					);
				} catch (err) {
					bitmap.close();
					throw err;
				}
				setLogoState({
					bitmap,
					aspect: bitmap.width / bitmap.height,
					name: picked.name,
				});
				setResult(null);
			} catch (err) {
				setLogoError(
					err instanceof Error
						? err.message
						: "Could not read that image.",
				);
			}
		},
		[setLogoState],
	);

	const element = useMemo(() => {
		if (typeof document === "undefined") return null;
		if (mode === "text") {
			const trimmed = text.trim();
			if (!trimmed) return null;
			const color =
				TEXT_COLORS.find((option) => option.key === textColor)?.value ??
				"#ffffff";
			const built = buildTextElement(trimmed, color);
			return built
				? {
						source: built.canvas as CanvasImageSource,
						aspect: built.aspect,
					}
				: null;
		}
		if (logo) {
			return {
				source: logo.bitmap as CanvasImageSource,
				aspect: logo.aspect,
			};
		}
		return null;
	}, [logo, mode, text, textColor]);

	useEffect(() => {
		const canvas = previewCanvasRef.current;
		if (!canvas || !source) return;
		const context = canvas.getContext("2d");
		if (!context) return;
		canvas.width = source.preview.width;
		canvas.height = source.preview.height;
		context.clearRect(0, 0, canvas.width, canvas.height);
		context.drawImage(source.preview, 0, 0);
		if (!element) return;
		const layoutResult = computeWatermarkLayout({
			layout: layoutMode,
			rotation,
			elementAspect: element.aspect,
			pageAspect: source.aspect,
		});
		drawWatermarkOnCanvas(context, {
			width: canvas.width,
			height: canvas.height,
			element: element.source,
			layout: layoutResult,
			opacity,
		});
	}, [element, layoutMode, opacity, rotation, source]);

	const hasElement = mode === "text" ? text.trim().length > 0 : logo !== null;
	const canApply =
		source !== null &&
		element !== null &&
		hasElement &&
		!processing &&
		!loading;

	const handleApply = useCallback(async () => {
		if (!source || !element || processing) return;
		setProcessing(true);
		setError(null);
		setProgress(null);
		const token = loadTokenRef.current;
		try {
			if (source.kind === "pdf") {
				let pngBytes: Uint8Array;
				if (
					mode === "text" &&
					element.source instanceof HTMLCanvasElement
				) {
					pngBytes = await canvasToPngBytes(element.source);
				} else if (logo) {
					pngBytes = await imageToPngBytes(logo.bitmap);
				} else {
					return;
				}
				const res = await watermarkPdf(source.file, {
					elementPng: pngBytes,
					elementAspect: element.aspect,
					layout: layoutMode,
					rotation,
					opacity,
					pages,
					onProgress: (done, total) => {
						if (loadTokenRef.current === token) {
							setProgress({ done, total });
						}
					},
				});
				if (loadTokenRef.current !== token) return;
				const name = getWatermarkedPdfName(source.file.name);
				setResult({ blob: res.blob, name });
				downloadBlob(res.blob, name);
			} else {
				const bitmap = bitmapRef.current;
				if (!bitmap) {
					throw new WatermarkError(
						"invalid",
						"The image is no longer available. Load it again.",
					);
				}
				const layoutResult = computeWatermarkLayout({
					layout: layoutMode,
					rotation,
					elementAspect: element.aspect,
					pageAspect: source.aspect,
				});
				const outputMime =
					source.imageFormat === "jpeg" ? "image/jpeg" : "image/png";
				const blob = await renderWatermarkedImage({
					bitmap,
					width: source.width,
					height: source.height,
					outputMime,
					element: element.source,
					layout: layoutResult,
					opacity,
				});
				if (loadTokenRef.current !== token) return;
				const name = getWatermarkedImageName(
					source.file.name,
					outputMime === "image/jpeg" ? "jpg" : "png",
				);
				setResult({ blob, name });
				downloadBlob(blob, name);
			}
		} catch (err) {
			if (loadTokenRef.current === token) {
				setError(
					describeError(
						err,
						"Could not add the watermark. Please try again.",
					),
				);
			}
		} finally {
			if (loadTokenRef.current === token) {
				setProcessing(false);
				setProgress(null);
			}
		}
	}, [
		element,
		layoutMode,
		logo,
		mode,
		opacity,
		pages,
		processing,
		rotation,
		source,
	]);

	return (
		<div
			className="relative min-h-[calc(100vh-64px)] bg-black"
			onDragEnter={handleDragEnter}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
		>
			{dragActive && (
				<div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-4 border-brand/60 bg-brand/10">
					<div className="rounded-xl border border-brand/40 bg-black/80 px-6 py-4 text-center">
						<Stamp className="mx-auto mb-2 h-8 w-8 text-brand" />
						<p className="font-medium text-white">
							{source
								? "Drop to replace the current file"
								: "Drop a PDF or image here"}
						</p>
					</div>
				</div>
			)}

			<input
				ref={fileInputRef}
				type="file"
				accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
				onChange={handleFileSelect}
				className="hidden"
			/>

			<div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="mb-8"
				>
					<h1 className="mb-2 text-4xl font-bold text-white">
						Watermark
					</h1>
					<p className="text-gray-400">
						Add a text or logo watermark to PDFs and images —
						tiled or centred, with adjustable opacity and rotation.
						Everything stays in your browser.
					</p>
				</motion.div>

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

				{error && (
					<div
						role="alert"
						className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300"
					>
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

				{!source && (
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
								<p className="text-white">Reading file…</p>
								<p className="mt-1 text-sm text-gray-400">
									Preparing a preview in your browser
								</p>
							</>
						) : (
							<>
								<Stamp className="mx-auto mb-4 h-12 w-12 text-gray-400" />
								<p className="mb-2 text-white">
									Drag &amp; drop a PDF or image here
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
									Choose File
								</button>
								<p className="mt-4 text-xs text-gray-400">
									PDF (up to 500 pages), JPEG, PNG or WebP ·{" "}
									{formatLimitBytes(MAX_FILE_SIZE_BYTES)} max
								</p>
							</>
						)}
					</div>
				)}

				{source && (
					<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
						<div className="min-w-0">
							<motion.div
								initial={{ opacity: 0, y: 10 }}
								animate={{ opacity: 1, y: 0 }}
								className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
							>
								<div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand">
									{source.kind === "pdf" ? (
										<FileText className="h-5 w-5 text-white" />
									) : (
										<ImageIcon className="h-5 w-5 text-white" />
									)}
								</div>
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium text-white">
										{source.file.name}
									</p>
									<p className="text-xs text-gray-400">
										{formatFileSize(source.file.size)} ·{" "}
										{source.kind === "pdf"
											? `${source.pageCount} page${
													source.pageCount === 1
														? ""
														: "s"
												}`
											: `${source.width} × ${source.height} px`}
									</p>
								</div>
								<div className="flex items-center gap-2">
									<button
										type="button"
										onClick={() =>
											fileInputRef.current?.click()
										}
										disabled={processing || loading}
										className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
									>
										Change file
									</button>
									<button
										type="button"
										onClick={handleRemove}
										disabled={processing}
										aria-label="Remove file"
										className="rounded-lg border border-white/15 p-1.5 text-gray-400 transition-colors hover:border-red-500/50 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
									>
										<X className="h-4 w-4" />
									</button>
								</div>
							</motion.div>

							<div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
								<canvas
									ref={previewCanvasRef}
									width={source.preview.width}
									height={source.preview.height}
									aria-label="Watermark preview"
									className="mx-auto block h-auto max-h-[68vh] w-auto max-w-full rounded-lg"
								/>
								<p className="mt-2 text-center text-xs text-gray-500">
									{source.kind === "pdf"
										? `Preview — page 1 of ${source.pageCount}${
												source.encrypted
													? " · opened from an owner-restricted PDF"
													: ""
											}`
										: "Preview"}
								</p>
							</div>

							{result && (
								<div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand/10 p-4">
									<div className="min-w-0">
										<p className="flex items-center gap-2 text-sm font-medium text-white">
											<CheckCircle2 className="h-4 w-4 text-brand" />
											Watermarked and downloaded
										</p>
										<p className="truncate text-xs text-gray-400">
											{result.name} ·{" "}
											{formatFileSize(result.blob.size)}
										</p>
									</div>
									<button
										type="button"
										onClick={() =>
											downloadBlob(
												result.blob,
												result.name,
											)
										}
										className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-brand/60"
									>
										<Download className="h-4 w-4" />
										Download again
									</button>
								</div>
							)}
						</div>

						<div className="rounded-xl border border-white/10 bg-white/5 p-4">
							<div className="space-y-5">
								<div>
									<p className="mb-2 text-sm font-medium text-white">
										Watermark
									</p>
									<Segmented
										label="Watermark type"
										value={mode}
										onChange={(value) => {
											setMode(value);
											setResult(null);
										}}
										options={[
											{
												value: "text",
												label: "Text",
												icon: (
													<Type className="h-3.5 w-3.5" />
												),
											},
											{
												value: "logo",
												label: "Logo",
												icon: (
													<ImageIcon className="h-3.5 w-3.5" />
												),
											},
										]}
									/>
								</div>

								{mode === "text" ? (
									<div>
										<label
											htmlFor="watermark-text"
											className="mb-2 block text-sm font-medium text-white"
										>
											Text
										</label>
										<input
											id="watermark-text"
											type="text"
											value={text}
											onChange={(e) =>
												setText(e.target.value)
											}
											maxLength={80}
											placeholder="e.g. CONFIDENTIAL"
											className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white placeholder-gray-500 transition-colors focus:border-brand"
										/>
										<div className="mt-2 flex flex-wrap items-center gap-2">
											<span className="text-xs text-gray-400">
												Colour
											</span>
											{TEXT_COLORS.map((option) => (
												<button
													key={option.key}
													type="button"
													onClick={() =>
														setTextColor(option.key)
													}
													aria-pressed={
														textColor === option.key
													}
													className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors ${
														textColor === option.key
															? "border-brand text-white"
															: "border-white/15 text-gray-400 hover:text-white"
													}`}
												>
													<span
														className="h-3 w-3 rounded-full border border-white/30"
														style={{
															backgroundColor:
																option.value,
														}}
													/>
													{option.label}
												</button>
											))}
										</div>
									</div>
								) : (
									<div>
										<input
											ref={logoInputRef}
											type="file"
											accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
											onChange={handleLogoSelect}
											className="hidden"
										/>
										<button
											type="button"
											onClick={() =>
												logoInputRef.current?.click()
											}
											className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 px-3 py-3 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white"
										>
											<Upload className="h-4 w-4" />
											{logo
												? "Change logo"
												: "Upload logo"}
										</button>
										{logo ? (
											<div className="mt-2 flex items-center justify-between gap-2 text-xs">
												<span className="min-w-0 truncate text-gray-300">
													{logo.name}
												</span>
												<button
													type="button"
													onClick={() => {
														setLogoState(null);
														setLogoError(null);
														setResult(null);
													}}
													className="text-gray-400 transition-colors hover:text-red-300"
												>
													Remove
												</button>
											</div>
										) : (
											<p className="mt-2 text-xs text-gray-500">
												PNG with transparency works
												best. JPEG, PNG or WebP.
											</p>
										)}
										{logoError && (
											<p
												role="alert"
												className="mt-2 text-xs text-red-300"
											>
												{logoError}
											</p>
										)}
									</div>
								)}

								<div>
									<div className="flex items-center justify-between">
										<label
											htmlFor="watermark-opacity"
											className="text-sm font-medium text-white"
										>
											Opacity
										</label>
										<span className="text-xs text-gray-400">
											{Math.round(opacity * 100)}%
										</span>
									</div>
									<input
										id="watermark-opacity"
										type="range"
										min={5}
										max={100}
										step={5}
										value={Math.round(opacity * 100)}
										onChange={(e) =>
											setOpacity(
												Number(e.target.value) / 100,
											)
										}
										className="mt-2 w-full accent-brand"
									/>
								</div>

								<div>
									<div className="flex items-center justify-between">
										<label
											htmlFor="watermark-rotation"
											className="text-sm font-medium text-white"
										>
											Rotation
										</label>
										<span className="text-xs text-gray-400">
											{rotation}°
										</span>
									</div>
									<input
										id="watermark-rotation"
										type="range"
										min={-90}
										max={90}
										step={5}
										value={rotation}
										onChange={(e) =>
											setRotation(Number(e.target.value))
										}
										className="mt-2 w-full accent-brand"
									/>
								</div>

								<div>
									<p className="mb-2 text-sm font-medium text-white">
										Layout
									</p>
									<Segmented
										label="Watermark layout"
										value={layoutMode}
										onChange={setLayoutMode}
										options={[
											{
												value: "tiled",
												label: "Tiled",
												icon: (
													<Grid3x3 className="h-3.5 w-3.5" />
												),
											},
											{
												value: "single",
												label: "Single (centre)",
												icon: (
													<Square className="h-3.5 w-3.5" />
												),
											},
										]}
									/>
								</div>

								{source.kind === "pdf" && (
									<div>
										<p className="mb-2 text-sm font-medium text-white">
											Pages
										</p>
										<Segmented
											label="Pages to watermark"
											value={pages}
											onChange={setPages}
											options={[
												{
													value: "all",
													label: "All pages",
												},
												{
													value: "first",
													label: "First page",
												},
											]}
										/>
									</div>
								)}

								<button
									type="button"
									onClick={handleApply}
									disabled={!canApply}
									className="flex w-full items-center justify-center rounded-xl bg-brand px-5 py-3 font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
								>
									{processing ? (
										<>
											<Loader2 className="mr-2 h-5 w-5 animate-spin" />
											{source.kind === "pdf" && progress
												? `Watermarking page ${progress.done} of ${progress.total}…`
												: "Applying watermark…"}
										</>
									) : (
										<>
											<Stamp className="mr-2 h-5 w-5" />
											{source.kind === "pdf"
												? "Watermark PDF"
												: "Watermark image"}
										</>
									)}
								</button>

								<p className="text-xs text-gray-500">
									{source.kind === "pdf"
										? "Watermarking rewrites the PDF, so existing digital signatures will no longer validate. The watermark is a visual layer, not copy protection."
										: "Images are re-encoded on export, so hidden metadata like EXIF/GPS is not carried over."}
								</p>
							</div>
						</div>
					</div>
				)}

				<section className="mt-12 rounded-xl border border-white/10 bg-white/5 p-5">
					<h2 className="text-sm font-semibold text-white">
						How it works
					</h2>
					<ul className="mt-3 space-y-2 text-xs text-gray-400">
						<li>
							<span className="text-gray-200">
								A visual watermark, not DRM.
							</span>{" "}
							PDF watermarks are drawn on top of each page as a
							transparent image layer, so the page&apos;s text
							stays selectable and searchable. Anyone who can edit
							the PDF can remove the watermark.
						</li>
						<li>
							<span className="text-gray-200">
								Works with any text.
							</span>{" "}
							Watermark text is rendered with your device&apos;s
							fonts, so Chinese, emoji and symbols work without
							uploading a font. Logos are embedded as PNG.
						</li>
						<li>
							<span className="text-gray-200">PDF notes.</span>{" "}
							Watermarking rewrites the PDF, so existing digital
							signatures will no longer validate. PDFs that need
							an open password must be unlocked first;
							owner-restricted PDFs that open without a password
							are handled automatically.
						</li>
						<li>
							<span className="text-gray-200">Images.</span> JPEG
							exports are re-encoded at quality 0.92; PNG and
							WebP inputs export as PNG. Re-encoding drops hidden
							metadata such as EXIF/GPS.
						</li>
					</ul>
				</section>

				<motion.div
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ delay: 0.5 }}
					className="mt-12 text-center"
				>
					<div className="inline-flex items-center text-sm text-gray-400">
						<Shield className="mr-2 h-4 w-4" />
						All processing happens locally • Your files never leave
						your device
					</div>
				</motion.div>
			</div>
		</div>
	);
}
