"use client";

import React, { useState, useCallback, useRef } from "react";
import Image from "next/image";
import { Upload, Download, Plus, Layers } from "lucide-react";
import {
	loadImage,
	type StitchDirection,
} from "@/utils/instasquare/imageProcessing";
import {
	assertFileSize,
	assertImageDimensions,
} from "@/utils/shared/limits";
import { safeHexColor } from "@/utils/shared/color";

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
			if (!file) return;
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
			if (!file) return;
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

			// Custom stitching with width ratio
			const canvas = document.createElement("canvas");
			const ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("Failed to get canvas context");

			// Always create a square canvas
			const squareSize = 1080; // Instagram square size
			canvas.width = squareSize;
			canvas.height = squareSize;

			// Fill background (only valid hex values reach the canvas)
			ctx.fillStyle = safeHexColor(bgColor, "#0a0a0a");
			ctx.fillRect(0, 0, canvas.width, canvas.height);

			// Calculate available space after padding
			const availableWidth = squareSize - padding * 2;
			const availableHeight = squareSize - padding * 2;

			if (direction === "horizontal") {
				// Calculate dimensions based on ratio for horizontal layout
				const totalContentWidth = availableWidth - gap;
				const widthA = Math.floor(
					totalContentWidth * (widthRatio / 100)
				);
				const widthB = totalContentWidth - widthA;

				// Draw image A (left side)
				const scaleA = Math.min(
					widthA / imgA.width,
					availableHeight / imgA.height
				);
				const drawWidthA = imgA.width * scaleA;
				const drawHeightA = imgA.height * scaleA;
				const xA = padding + (widthA - drawWidthA) / 2;
				const yA = padding + (availableHeight - drawHeightA) / 2;
				ctx.drawImage(imgA, xA, yA, drawWidthA, drawHeightA);

				// Draw image B (right side)
				const scaleB = Math.min(
					widthB / imgB.width,
					availableHeight / imgB.height
				);
				const drawWidthB = imgB.width * scaleB;
				const drawHeightB = imgB.height * scaleB;
				const xB = padding + widthA + gap + (widthB - drawWidthB) / 2;
				const yB = padding + (availableHeight - drawHeightB) / 2;
				ctx.drawImage(imgB, xB, yB, drawWidthB, drawHeightB);
			} else {
				// Vertical stitch with height ratio
				const totalContentHeight = availableHeight - gap;
				const heightA = Math.floor(
					totalContentHeight * (widthRatio / 100)
				);
				const heightB = totalContentHeight - heightA;

				// Draw image A (top)
				const scaleA = Math.min(
					availableWidth / imgA.width,
					heightA / imgA.height
				);
				const drawWidthA = imgA.width * scaleA;
				const drawHeightA = imgA.height * scaleA;
				const xA = padding + (availableWidth - drawWidthA) / 2;
				const yA = padding + (heightA - drawHeightA) / 2;
				ctx.drawImage(imgA, xA, yA, drawWidthA, drawHeightA);

				// Draw image B (bottom)
				const scaleB = Math.min(
					availableWidth / imgB.width,
					heightB / imgB.height
				);
				const drawWidthB = imgB.width * scaleB;
				const drawHeightB = imgB.height * scaleB;
				const xB = padding + (availableWidth - drawWidthB) / 2;
				const yB =
					padding + heightA + gap + (heightB - drawHeightB) / 2;
				ctx.drawImage(imgB, xB, yB, drawWidthB, drawHeightB);
			}

			// Convert to blob
			const blob = await new Promise<Blob>((resolve, reject) => {
				canvas.toBlob((blob) => {
					if (blob) resolve(blob);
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

	// Cleanup
	React.useEffect(() => {
		return () => {
			if (urlA) URL.revokeObjectURL(urlA);
			if (urlB) URL.revokeObjectURL(urlB);
			if (resultUrl) URL.revokeObjectURL(resultUrl);
		};
	}, [resultUrl, urlA, urlB]);

	return (
		<div className="grid lg:grid-cols-2 gap-8">
			{/* Input Section */}
			<div className="bg-white/5 backdrop-blur-lg rounded-2xl p-6 border border-white/10">
				<h2 className="text-xl font-semibold text-white mb-6 flex items-center">
					<Upload className="w-5 h-5 mr-2" />
					Source Images
				</h2>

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
				<div className="grid grid-cols-2 gap-4 mb-4">
					<div>
						<button
							type="button"
							onClick={() => inputARef.current?.click()}
							className="block w-full bg-brand/20 border border-brand/50 text-white font-medium py-2 px-4 rounded-lg text-center hover:bg-brand/30 transition-colors text-sm"
						>
							Image A
						</button>
						<div className="mt-2 aspect-square bg-black/50 rounded-lg overflow-hidden border border-white/10">
							{urlA ? (
								<div className="relative w-full h-full">
									<Image
										src={urlA}
										alt="Image A preview"
										fill
										className="object-contain"
										sizes="(max-width: 768px) 50vw, 25vw"
									/>
								</div>
							) : (
								<div className="w-full h-full flex items-center justify-center">
									<Plus className="w-8 h-8 text-gray-400" />
								</div>
							)}
						</div>
					</div>

					<div>
						<button
							type="button"
							onClick={() => inputBRef.current?.click()}
							className="block w-full bg-brand/20 border border-brand/50 text-white font-medium py-2 px-4 rounded-lg text-center hover:bg-brand/30 transition-colors text-sm"
						>
							Image B
						</button>
						<div className="mt-2 aspect-square bg-black/50 rounded-lg overflow-hidden border border-white/10">
							{urlB ? (
								<div className="relative w-full h-full">
									<Image
										src={urlB}
										alt="Image B preview"
										fill
										className="object-contain"
										sizes="(max-width: 768px) 50vw, 25vw"
									/>
								</div>
							) : (
								<div className="w-full h-full flex items-center justify-center">
									<Plus className="w-8 h-8 text-gray-400" />
								</div>
							)}
						</div>
					</div>
				</div>

				{error && (
					<div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
						{error}
					</div>
				)}

				<div className="space-y-3 mb-4">
					<div>
						<label className="text-sm text-gray-400 mb-1 block">
							Direction
						</label>
						<div className="grid grid-cols-2 gap-2">
							<button
								type="button"
								aria-pressed={direction === "horizontal"}
								onClick={() => setDirection("horizontal")}
								className={`py-2 px-4 rounded-lg border transition-colors ${
									direction === "horizontal"
										? "bg-brand/20 border-brand/60 text-white"
										: "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
								}`}
							>
								Horizontal
							</button>
							<button
								type="button"
								aria-pressed={direction === "vertical"}
								onClick={() => setDirection("vertical")}
								className={`py-2 px-4 rounded-lg border transition-colors ${
									direction === "vertical"
										? "bg-brand/20 border-brand/60 text-white"
										: "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
								}`}
							>
								Vertical
							</button>
						</div>
					</div>

					<div>
						<label className="text-sm text-gray-400 mb-1 block">
							{direction === "horizontal" ? "Width" : "Height"}{" "}
							Distribution: {widthRatio}% / {100 - widthRatio}%
						</label>
						<div className="flex items-center gap-2">
							<span className="text-xs text-gray-300">A</span>
							<input
								type="range"
								min={20}
								max={80}
								value={widthRatio}
								onChange={(e) =>
									setWidthRatio(Number(e.target.value))
								}
								className="flex-1 accent-brand"
							/>
							<span className="text-xs text-gray-300">B</span>
						</div>
						<div className="flex justify-between mt-1">
							<span className="text-xs text-gray-400">
								{widthRatio}%
							</span>
							<span className="text-xs text-gray-400">
								{100 - widthRatio}%
							</span>
						</div>
					</div>

					<div>
						<label className="text-sm text-gray-400 mb-1 block">
							Gap: {gap}px
						</label>
						<input
							type="range"
							min={0}
							max={100}
							value={gap}
							onChange={(e) => setGap(Number(e.target.value))}
							className="w-full accent-brand"
						/>
					</div>

					<div>
						<label className="text-sm text-gray-400 mb-1 block">
							Padding: {padding}px
						</label>
						<input
							type="range"
							min={0}
							max={100}
							value={padding}
							onChange={(e) => setPadding(Number(e.target.value))}
							className="w-full accent-brand"
						/>
					</div>

					<div>
						<label className="text-sm text-gray-400 mb-1 block">
							Background
						</label>
						<div className="flex gap-2">
							<input
								type="color"
								value={bgColor}
								onChange={(e) => setBgColor(e.target.value)}
								className="w-12 h-10 bg-transparent border border-white/20 rounded-lg cursor-pointer"
							/>
							<input
								type="text"
								value={bgColor}
								onChange={(e) => setBgColor(e.target.value)}
								className="flex-1 bg-white/10 border border-white/20 rounded-lg px-4 py-2 text-white focus:border-brand"
							/>
						</div>
					</div>
				</div>

				<button
					onClick={processStitch}
					disabled={!fileA || !fileB || processing}
					className="w-full py-3 bg-brand text-white font-medium rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-brand/90 transition-colors"
				>
					{processing ? "Processing..." : "Stitch Images"}
				</button>
			</div>

			{/* Result Section */}
			<div className="bg-white/5 backdrop-blur-lg rounded-2xl p-6 border border-white/10">
				<h2 className="text-xl font-semibold text-white mb-6 flex items-center">
					<Layers className="w-5 h-5 mr-2" />
					Result
				</h2>

				<div
					className="bg-black/50 rounded-xl overflow-hidden border border-white/10 mb-4"
					style={{ minHeight: "400px" }}
				>
					{resultUrl ? (
						<div
							className="relative w-full"
							style={{ minHeight: "400px" }}
						>
							<Image
								src={resultUrl}
								alt="Result"
								fill
								className="object-contain"
								sizes="(max-width: 768px) 100vw, 50vw"
							/>
						</div>
					) : (
						<div
							className="w-full h-full flex items-center justify-center text-gray-400"
							style={{ minHeight: "400px" }}
						>
							<div className="text-center">
								<Layers className="w-12 h-12 mx-auto mb-2 opacity-50" />
								<p className="text-sm">
									Stitched result will appear here
								</p>
							</div>
						</div>
					)}
				</div>

				{resultUrl && (
					<button
						onClick={download}
						className="w-full py-3 bg-white/10 backdrop-blur text-white font-medium rounded-xl hover:bg-white/20 transition-all flex items-center justify-center"
					>
						<Download className="w-5 h-5 mr-2" />
						Download Image
					</button>
				)}
			</div>
		</div>
	);
}
