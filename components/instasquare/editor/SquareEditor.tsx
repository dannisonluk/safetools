"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
	Crop,
	Download,
	ImageIcon,
	Loader2,
	Palette,
	Sparkles,
	X,
} from "lucide-react";
import ErrorBanner from "@/components/shared/ErrorBanner";
import SegmentedControl, {
	type SegmentedOption,
} from "@/components/shared/SegmentedControl";
import { useFileDrop } from "@/hooks/useFileDrop";
import { Listbox, type ListboxOption } from "@/components/instasquare/Listbox";
import {
	loadImage,
	squareByCrop,
	squareWithBlur,
	squareWithColor,
} from "@/utils/instasquare/imageProcessing";
import { isImageFile } from "@/utils/shared/fileTypes";
import { formatFileSize } from "@/utils/shared/format";
import {
	assertFileSize,
	assertImageDimensions,
} from "@/utils/shared/limits";
import ImagePreview from "./ImagePreview";

type SquareMode = "crop" | "color" | "blur";

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<SquareMode>> = [
	{
		value: "crop",
		label: "Crop",
		icon: <Crop className="h-3.5 w-3.5" />,
	},
	{
		value: "color",
		label: "Color",
		icon: <Palette className="h-3.5 w-3.5" />,
	},
	{
		value: "blur",
		label: "Blur",
		icon: <Sparkles className="h-3.5 w-3.5" />,
	},
];

const SIZE_OPTIONS: Array<ListboxOption<number>> = [
	{ label: "1080 × 1080 (Instagram)", value: 1080 },
	{ label: "2048 × 2048 (High)", value: 2048 },
	{ label: "4096 × 4096 (4K)", value: 4096 },
];

export default function SquareEditor() {
	const [file, setFile] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [resultUrl, setResultUrl] = useState<string | null>(null);
	const [mode, setMode] = useState<SquareMode>("crop");
	const [bgColor, setBgColor] = useState("#1a1a1a");
	const [size, setSize] = useState(1080);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const loadSelectedFile = useCallback(
		(selectedFile: File) => {
			if (!isImageFile(selectedFile)) {
				setError("That file is not an image. Please choose a photo.");
				return;
			}
			try {
				assertFileSize(selectedFile);
			} catch (err) {
				setError(
					err instanceof Error
						? err.message
						: "This file is too large."
				);
				return;
			}

			if (previewUrl) URL.revokeObjectURL(previewUrl);
			if (resultUrl) URL.revokeObjectURL(resultUrl);

			setError(null);
			setFile(selectedFile);
			setPreviewUrl(URL.createObjectURL(selectedFile));
			setResultUrl(null);
		},
		[previewUrl, resultUrl]
	);

	const handleFileSelect = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const selectedFile = e.target.files?.[0];
			e.target.value = "";
			if (selectedFile) loadSelectedFile(selectedFile);
		},
		[loadSelectedFile]
	);

	const { dragActive, dropHandlers } = useFileDrop({
		onFiles: useCallback(
			(files: File[]) => {
				if (files[0]) loadSelectedFile(files[0]);
			},
			[loadSelectedFile]
		),
		disabled: processing,
	});

	const handleClear = useCallback(() => {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		if (resultUrl) URL.revokeObjectURL(resultUrl);
		setFile(null);
		setPreviewUrl(null);
		setResultUrl(null);
		setError(null);
	}, [previewUrl, resultUrl]);

	const processImage = useCallback(async () => {
		if (!file) return;

		setProcessing(true);
		setError(null);
		const tempUrl = URL.createObjectURL(file);

		try {
			const img = await loadImage(tempUrl);
			assertImageDimensions(
				img.naturalWidth || img.width,
				img.naturalHeight || img.height,
				file.name
			);
			let blob: Blob;

			switch (mode) {
				case "crop":
					blob = await squareByCrop(img, size);
					break;
				case "color":
					blob = await squareWithColor(img, size, bgColor);
					break;
				case "blur":
					blob = await squareWithBlur(img, size);
					break;
			}

			if (resultUrl) URL.revokeObjectURL(resultUrl);
			setResultUrl(URL.createObjectURL(blob));
		} catch (err) {
			console.error("Processing failed:", err);
			setError(
				err instanceof Error
					? err.message
					: "Processing failed. Please try another image."
			);
		} finally {
			URL.revokeObjectURL(tempUrl);
			setProcessing(false);
		}
	}, [file, mode, size, bgColor, resultUrl]);

	const download = useCallback(() => {
		if (!resultUrl) return;
		const a = document.createElement("a");
		a.href = resultUrl;
		a.download = `instagram-square-${Date.now()}.png`;
		a.click();
	}, [resultUrl]);

	useEffect(() => {
		return () => {
			if (previewUrl) URL.revokeObjectURL(previewUrl);
			if (resultUrl) URL.revokeObjectURL(resultUrl);
		};
	}, [previewUrl, resultUrl]);

	return (
		<div className="space-y-4">
			<input
				ref={fileInputRef}
				type="file"
				accept="image/*"
				onChange={handleFileSelect}
				className="hidden"
			/>

			{error && (
				<ErrorBanner
					message={error}
					onDismiss={() => setError(null)}
				/>
			)}

			<div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_20rem] lg:items-stretch">
				{/* Main preview stage */}
				<section
					aria-label="Image preview"
					{...dropHandlers}
					className={`rounded-lg border p-4 transition-colors sm:p-5 ${
						dragActive
							? "border-brand bg-brand/5"
							: "border-neutral-800 bg-[#0a0a0c]"
					}`}
				>
					{!file ? (
						<div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-md border border-dashed border-neutral-700 bg-[#050506] p-8 text-center">
							<ImageIcon className="mb-3 h-7 w-7 text-neutral-500" />
							<p className="text-sm font-medium text-white">
								Drop an image here
							</p>
							<p className="mt-1 text-xs text-neutral-500">
								PNG, JPG, WebP, GIF · export as square PNG up to
								4K
							</p>
							<button
								type="button"
								onClick={() => fileInputRef.current?.click()}
								className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90"
							>
								Select image
							</button>
						</div>
					) : (
						<>
							<div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
								<div className="min-w-0">
									<p className="truncate text-sm font-medium text-white">
										{file.name}
									</p>
									<p className="font-mono text-xs text-neutral-500">
										{formatFileSize(file.size)}
									</p>
								</div>
								<div className="flex items-center gap-1.5">
									<button
										type="button"
										onClick={() =>
											fileInputRef.current?.click()
										}
										className="rounded-md border border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white"
									>
										Replace
									</button>
									<button
										type="button"
										onClick={handleClear}
										aria-label="Remove image"
										className="rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
									>
										<X className="h-4 w-4" />
									</button>
								</div>
							</div>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
								<ImagePreview
									url={previewUrl}
									alt="Original"
									label="Original"
								/>
								<ImagePreview
									url={resultUrl}
									alt="Result"
									label="Output"
									emptyText="Click Generate to preview"
								/>
							</div>
						</>
					)}
				</section>

				{/* Compact controls inspector */}
				<aside
					aria-label="Square settings"
					className="flex flex-col rounded-lg border border-neutral-800 bg-[#0a0a0c] p-5"
				>
					<h2 className="text-xs font-medium uppercase tracking-wider text-neutral-500">
						Settings
					</h2>

					<div className="mt-4 flex flex-1 flex-col gap-5">
						<div>
							<p className="mb-2 text-xs font-medium text-neutral-300">
								Square method
							</p>
							<SegmentedControl
								label="Square method"
								value={mode}
								options={MODE_OPTIONS}
								onChange={setMode}
								fullWidth
							/>
						</div>

						<div>
							<label className="mb-2 block text-xs font-medium text-neutral-300">
								Output size
							</label>
							<Listbox
								value={size}
								onChange={setSize}
								options={SIZE_OPTIONS}
							/>
						</div>

						{mode === "color" && (
							<div>
								<label className="mb-2 block text-xs font-medium text-neutral-300">
									Background color
								</label>
								<div className="flex gap-2">
									<input
										type="color"
										value={bgColor}
										onChange={(e) =>
											setBgColor(e.target.value)
										}
										aria-label="Pick background color"
										className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-neutral-800 bg-[#0c0c0e] p-0.5"
									/>
									<input
										type="text"
										value={bgColor}
										onChange={(e) =>
											setBgColor(e.target.value)
										}
										aria-label="Background color hex"
										className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-[#0c0c0e] px-3 py-1.5 font-mono text-sm text-white focus:border-brand focus:outline-none"
									/>
								</div>
							</div>
						)}

						<div className="mt-auto space-y-2 border-t border-neutral-800 pt-4">
							<button
								type="button"
								onClick={processImage}
								disabled={!file || processing}
								className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
							>
								{processing ? (
									<>
										<Loader2 className="h-4 w-4 animate-spin" />
										<span>Generating…</span>
									</>
								) : (
									<span>Generate square</span>
								)}
							</button>

							<button
								type="button"
								onClick={download}
								disabled={!resultUrl}
								className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-neutral-700 bg-transparent px-4 py-2 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
							>
								<Download className="h-4 w-4" />
								<span>Download PNG</span>
							</button>
						</div>
					</div>
				</aside>
			</div>
		</div>
	);
}
