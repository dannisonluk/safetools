"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Download, Layers, Loader2, Plus, X } from "lucide-react";
import ErrorBanner from "@/components/shared/ErrorBanner";
import SegmentedControl, {
	type SegmentedOption,
} from "@/components/shared/SegmentedControl";
import {
	loadImage,
	type StitchDirection,
} from "@/utils/instasquare/imageProcessing";
import { safeHexColor } from "@/utils/shared/color";
import { isImageFile } from "@/utils/shared/fileTypes";
import {
	assertFileSize,
	assertImageDimensions,
} from "@/utils/shared/limits";

const DIRECTION_OPTIONS: ReadonlyArray<SegmentedOption<StitchDirection>> = [
	{ value: "horizontal", label: "Horizontal" },
	{ value: "vertical", label: "Vertical" },
];

export default function StitchEditor() {
	const [fileA, setFileA] = useState<File | null>(null);
	const [fileB, setFileB] = useState<File | null>(null);
	const [urlA, setUrlA] = useState<string | null>(null);
	const [urlB, setUrlB] = useState<string | null>(null);
	const [resultUrl, setResultUrl] = useState<string | null>(null);
	const [direction, setDirection] = useState<StitchDirection>("horizontal");
	const [gap, setGap] = useState(20);
	const [bgColor, setBgColor] = useState("#0a0a0a");
	const [widthRatio, setWidthRatio] = useState(50);
	const [padding, setPadding] = useState(20);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const inputARef = useRef<HTMLInputElement>(null);
	const inputBRef = useRef<HTMLInputElement>(null);

	const handleSelectA = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const file = e.target.files?.[0];
			e.target.value = "";
			if (!file) return;
			if (!isImageFile(file)) {
				setError("That file is not an image. Please choose a photo.");
				return;
			}
			try {
				assertFileSize(file);
			} catch (err) {
				setError(
					err instanceof Error
						? err.message
						: "This file is too large."
				);
				return;
			}
			if (urlA) URL.revokeObjectURL(urlA);
			setError(null);
			setFileA(file);
			setUrlA(URL.createObjectURL(file));
			setResultUrl(null);
		},
		[urlA]
	);

	const handleSelectB = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const file = e.target.files?.[0];
			e.target.value = "";
			if (!file) return;
			if (!isImageFile(file)) {
				setError("That file is not an image. Please choose a photo.");
				return;
			}
			try {
				assertFileSize(file);
			} catch (err) {
				setError(
					err instanceof Error
						? err.message
						: "This file is too large."
				);
				return;
			}
			if (urlB) URL.revokeObjectURL(urlB);
			setError(null);
			setFileB(file);
			setUrlB(URL.createObjectURL(file));
			setResultUrl(null);
		},
		[urlB]
	);

	const clearA = useCallback(() => {
		if (urlA) URL.revokeObjectURL(urlA);
		setFileA(null);
		setUrlA(null);
		setResultUrl(null);
	}, [urlA]);

	const clearB = useCallback(() => {
		if (urlB) URL.revokeObjectURL(urlB);
		setFileB(null);
		setUrlB(null);
		setResultUrl(null);
	}, [urlB]);

	const processStitch = useCallback(async () => {
		if (!fileA || !fileB) return;

		setProcessing(true);
		setError(null);
		const tempA = URL.createObjectURL(fileA);
		const tempB = URL.createObjectURL(fileB);

		try {
			const imgA = await loadImage(tempA);
			const imgB = await loadImage(tempB);
			assertImageDimensions(
				imgA.naturalWidth || imgA.width,
				imgA.naturalHeight || imgA.height,
				fileA.name
			);
			assertImageDimensions(
				imgB.naturalWidth || imgB.width,
				imgB.naturalHeight || imgB.height,
				fileB.name
			);

			const canvas = document.createElement("canvas");
			const ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("Failed to get canvas context");

			const squareSize = 1080;
			canvas.width = squareSize;
			canvas.height = squareSize;

			ctx.fillStyle = safeHexColor(bgColor, "#0a0a0a");
			ctx.fillRect(0, 0, canvas.width, canvas.height);

			const availableWidth = squareSize - padding * 2;
			const availableHeight = squareSize - padding * 2;

			if (direction === "horizontal") {
				const totalContentWidth = availableWidth - gap;
				const widthA = Math.floor(
					totalContentWidth * (widthRatio / 100)
				);
				const widthB = totalContentWidth - widthA;

				const scaleA = Math.min(
					widthA / imgA.width,
					availableHeight / imgA.height
				);
				const drawWidthA = imgA.width * scaleA;
				const drawHeightA = imgA.height * scaleA;
				ctx.drawImage(
					imgA,
					padding + (widthA - drawWidthA) / 2,
					padding + (availableHeight - drawHeightA) / 2,
					drawWidthA,
					drawHeightA
				);

				const scaleB = Math.min(
					widthB / imgB.width,
					availableHeight / imgB.height
				);
				const drawWidthB = imgB.width * scaleB;
				const drawHeightB = imgB.height * scaleB;
				ctx.drawImage(
					imgB,
					padding + widthA + gap + (widthB - drawWidthB) / 2,
					padding + (availableHeight - drawHeightB) / 2,
					drawWidthB,
					drawHeightB
				);
			} else {
				const totalContentHeight = availableHeight - gap;
				const heightA = Math.floor(
					totalContentHeight * (widthRatio / 100)
				);
				const heightB = totalContentHeight - heightA;

				const scaleA = Math.min(
					availableWidth / imgA.width,
					heightA / imgA.height
				);
				const drawWidthA = imgA.width * scaleA;
				const drawHeightA = imgA.height * scaleA;
				ctx.drawImage(
					imgA,
					padding + (availableWidth - drawWidthA) / 2,
					padding + (heightA - drawHeightA) / 2,
					drawWidthA,
					drawHeightA
				);

				const scaleB = Math.min(
					availableWidth / imgB.width,
					heightB / imgB.height
				);
				const drawWidthB = imgB.width * scaleB;
				const drawHeightB = imgB.height * scaleB;
				ctx.drawImage(
					imgB,
					padding + (availableWidth - drawWidthB) / 2,
					padding + heightA + gap + (heightB - drawHeightB) / 2,
					drawWidthB,
					drawHeightB
				);
			}

			const blob = await new Promise<Blob>((resolve, reject) => {
				canvas.toBlob((nextBlob) => {
					if (nextBlob) resolve(nextBlob);
					else
						reject(
							new Error(
								"Could not encode the stitched image. The canvas may be too large."
							)
						);
				}, "image/png");
			});

			if (resultUrl) URL.revokeObjectURL(resultUrl);
			setResultUrl(URL.createObjectURL(blob));
		} catch (err) {
			console.error("Stitching failed:", err);
			setError(
				err instanceof Error
					? err.message
					: "Stitching failed. Please try other images."
			);
		} finally {
			URL.revokeObjectURL(tempA);
			URL.revokeObjectURL(tempB);
			setProcessing(false);
		}
	}, [fileA, fileB, direction, gap, bgColor, widthRatio, padding, resultUrl]);

	const download = useCallback(() => {
		if (!resultUrl) return;
		const a = document.createElement("a");
		a.href = resultUrl;
		a.download = `instagram-stitch-${Date.now()}.png`;
		a.click();
	}, [resultUrl]);

	useEffect(() => {
		return () => {
			if (urlA) URL.revokeObjectURL(urlA);
			if (urlB) URL.revokeObjectURL(urlB);
			if (resultUrl) URL.revokeObjectURL(resultUrl);
		};
	}, [resultUrl, urlA, urlB]);

	return (
		<div className="space-y-4">
			<input
				ref={inputARef}
				type="file"
				accept="image/*"
				onChange={handleSelectA}
				className="hidden"
			/>
			<input
				ref={inputBRef}
				type="file"
				accept="image/*"
				onChange={handleSelectB}
				className="hidden"
			/>

			{error && (
				<ErrorBanner
					message={error}
					onDismiss={() => setError(null)}
				/>
			)}

			<div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_20rem] lg:items-stretch">
				{/* Main square preview stage */}
				<section
					aria-label="Stitched preview"
					className="flex flex-col rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4 sm:p-5"
				>
					<div className="mb-3 flex items-center justify-between gap-2">
						<span className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">
							Output · 1080 × 1080
						</span>
					</div>

					<div className="my-auto flex w-full items-center justify-center">
						<div className="relative aspect-square w-full max-w-[420px] overflow-hidden rounded-md border border-neutral-800 bg-[#050506]">
						{resultUrl ? (
							<Image
								src={resultUrl}
								alt="Stitched result"
								fill
								unoptimized
								className="object-contain"
								sizes="(max-width: 1024px) 100vw, 540px"
							/>
						) : (
							<div className="flex h-full w-full items-center justify-center p-6 text-center text-neutral-500">
								<div>
									<Layers className="mx-auto mb-2 h-8 w-8 text-neutral-700" />
									<p className="text-xs">
										Select Image A and Image B, then click
										Stitch images
									</p>
								</div>
							</div>
						)}
					</div>
					</div>
				</section>

				{/* Compact controls inspector */}
				<aside
					aria-label="Stitch settings"
					className="flex flex-col rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4"
				>
					<h2 className="text-xs font-medium uppercase tracking-wider text-neutral-500">
						Sources
					</h2>

					<div className="mt-2.5 grid grid-cols-2 gap-2">
						{[
							{
								label: "Image A",
								url: urlA,
								inputRef: inputARef,
								onClear: clearA,
							},
							{
								label: "Image B",
								url: urlB,
								inputRef: inputBRef,
								onClear: clearB,
							},
						].map((slot) => (
							<div key={slot.label} className="relative">
								<button
									type="button"
									onClick={() =>
										slot.inputRef.current?.click()
									}
									className="group block w-full overflow-hidden rounded-md border border-neutral-800 bg-[#050506] text-left transition-colors hover:border-neutral-600"
								>
									<div className="relative aspect-[16/10] w-full">
										{slot.url ? (
											<Image
												src={slot.url}
												alt={slot.label}
												fill
												unoptimized
												className="object-contain"
												sizes="140px"
											/>
										) : (
											<div className="flex h-full w-full items-center justify-center">
												<Plus className="h-5 w-5 text-neutral-600 transition-colors group-hover:text-neutral-300" />
											</div>
										)}
									</div>
									<div className="border-t border-neutral-800 px-2 py-1 text-center font-mono text-[11px] text-neutral-400">
										{slot.label}
									</div>
								</button>
								{slot.url && (
									<button
										type="button"
										onClick={slot.onClear}
										aria-label={`Remove ${slot.label}`}
										className="absolute right-1 top-1 rounded bg-black/80 p-1 text-neutral-300 transition-colors hover:text-red-300"
									>
										<X className="h-3 w-3" />
									</button>
								)}
							</div>
						))}
					</div>

					<div className="mt-3.5 flex flex-1 flex-col gap-3 border-t border-neutral-800 pt-3.5">
						<div>
							<p className="mb-2 text-xs font-medium text-neutral-300">
								Direction
							</p>
							<SegmentedControl
								label="Direction"
								value={direction}
								options={DIRECTION_OPTIONS}
								onChange={setDirection}
								fullWidth
							/>
						</div>

						<div>
							<div className="mb-1.5 flex items-center justify-between text-xs">
								<label
									htmlFor="stitch-ratio"
									className="font-medium text-neutral-300"
								>
									{direction === "horizontal"
										? "Width split"
										: "Height split"}
								</label>
								<span className="font-mono text-neutral-400">
									{widthRatio}% / {100 - widthRatio}%
								</span>
							</div>
							<input
								id="stitch-ratio"
								type="range"
								min={20}
								max={80}
								value={widthRatio}
								onChange={(e) =>
									setWidthRatio(Number(e.target.value))
								}
								className="w-full accent-brand"
							/>
						</div>

						<div>
							<div className="mb-1.5 flex items-center justify-between text-xs">
								<label
									htmlFor="stitch-gap"
									className="font-medium text-neutral-300"
								>
									Gap
								</label>
								<span className="font-mono text-neutral-400">
									{gap}px
								</span>
							</div>
							<input
								id="stitch-gap"
								type="range"
								min={0}
								max={100}
								value={gap}
								onChange={(e) => setGap(Number(e.target.value))}
								className="w-full accent-brand"
							/>
						</div>

						<div>
							<div className="mb-1.5 flex items-center justify-between text-xs">
								<label
									htmlFor="stitch-padding"
									className="font-medium text-neutral-300"
								>
									Padding
								</label>
								<span className="font-mono text-neutral-400">
									{padding}px
								</span>
							</div>
							<input
								id="stitch-padding"
								type="range"
								min={0}
								max={100}
								value={padding}
								onChange={(e) =>
									setPadding(Number(e.target.value))
								}
								className="w-full accent-brand"
							/>
						</div>

						<div>
							<label className="mb-2 block text-xs font-medium text-neutral-300">
								Background
							</label>
							<div className="flex gap-2">
								<input
									type="color"
									value={bgColor}
									onChange={(e) => setBgColor(e.target.value)}
									aria-label="Pick background color"
									className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-neutral-800 bg-[#0c0c0e] p-0.5"
								/>
								<input
									type="text"
									value={bgColor}
									onChange={(e) => setBgColor(e.target.value)}
									aria-label="Background color hex"
									className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-[#0c0c0e] px-3 py-1.5 font-mono text-sm text-white focus:border-brand focus:outline-none"
								/>
							</div>
						</div>

						<div className="mt-auto space-y-2 border-t border-neutral-800 pt-3.5">
							<button
								type="button"
								onClick={processStitch}
								disabled={!fileA || !fileB || processing}
								className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
							>
								{processing ? (
									<>
										<Loader2 className="h-4 w-4 animate-spin" />
										<span>Stitching…</span>
									</>
								) : (
									<span>Stitch images</span>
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
