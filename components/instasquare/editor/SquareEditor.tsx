"use client";

import React, { useState, useCallback, useRef } from "react";
import { Upload, Download, Crop, Palette, ImageIcon } from "lucide-react";
import ImagePreview from "./ImagePreview";
import {
	squareByCrop,
	squareWithColor,
	squareWithBlur,
	loadImage,
} from "@/utils/instasquare/imageProcessing";

import { Listbox, ListboxOption } from "@/components/instasquare/Listbox";
import {
	assertFileSize,
	assertImageDimensions,
} from "@/utils/shared/limits";

const sizeOptions: Array<ListboxOption<number>> = [
	{ label: "1080×1080 (Instagram)", value: 1080 },
	{ label: "2048×2048 (High)", value: 2048 },
	{ label: "4096×4096 (4K)", value: 4096 },
];

export default function SquareEditor() {
	const [file, setFile] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [resultUrl, setResultUrl] = useState<string | null>(null);
	const [mode, setMode] = useState<"crop" | "color" | "blur">("crop");
	const [bgColor, setBgColor] = useState("#1a1a1a");
	const [size, setSize] = useState(1080);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const handleFileSelect = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const selectedFile = e.target.files?.[0];
			if (!selectedFile) return;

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

			// Clean up previous URLs
			if (previewUrl) URL.revokeObjectURL(previewUrl);
			if (resultUrl) URL.revokeObjectURL(resultUrl);

			setError(null);
			setFile(selectedFile);
			setPreviewUrl(URL.createObjectURL(selectedFile));
			setResultUrl(null);
		},
		[previewUrl, resultUrl]
	);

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

	// Cleanup on unmount
	React.useEffect(() => {
		return () => {
			if (previewUrl) URL.revokeObjectURL(previewUrl);
			if (resultUrl) URL.revokeObjectURL(resultUrl);
		};
	}, [previewUrl, resultUrl]);

	return (
		<div className="grid lg:grid-cols-2 gap-8">
			{/* Input Section */}
			<div className="bg-white/5 backdrop-blur-lg rounded-2xl p-6 border border-white/10">
				<h2 className="text-xl font-semibold text-white mb-6 flex items-center">
					<Upload className="w-5 h-5 mr-2" />
					Source Image
				</h2>

				<div className="space-y-4 mb-6">
					<input
						ref={fileInputRef}
						type="file"
						accept="image/*"
						onChange={handleFileSelect}
						className="hidden"
					/>
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						className="w-full bg-brand text-white font-medium py-3 px-6 rounded-xl text-center hover:bg-brand/90 transition-colors"
					>
						Choose Image
					</button>

					{error && (
						<div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
							{error}
						</div>
					)}

					{/* Mode Selection */}
					<div className="grid grid-cols-3 gap-2">
						<button
							type="button"
							aria-pressed={mode === "crop"}
							onClick={() => setMode("crop")}
							className={`p-3 rounded-lg border transition-colors ${
								mode === "crop"
									? "bg-brand/20 border-brand/60 text-white"
									: "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
							}`}
						>
							<Crop className="w-4 h-4 mx-auto mb-1" />
							<span className="text-xs">Crop</span>
						</button>
						<button
							type="button"
							aria-pressed={mode === "color"}
							onClick={() => setMode("color")}
							className={`p-3 rounded-lg border transition-colors ${
								mode === "color"
									? "bg-brand/20 border-brand/60 text-white"
									: "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
							}`}
						>
							<Palette className="w-4 h-4 mx-auto mb-1" />
							<span className="text-xs">Color Fill</span>
						</button>
						<button
							type="button"
							aria-pressed={mode === "blur"}
							onClick={() => setMode("blur")}
							className={`p-3 rounded-lg border transition-colors ${
								mode === "blur"
									? "bg-brand/20 border-brand/60 text-white"
									: "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
							}`}
						>
							<ImageIcon className="w-4 h-4 mx-auto mb-1" />
							<span className="text-xs">Blur Fill</span>
						</button>
					</div>

					{/* Settings */}
					<div className="space-y-3">
						<div>
							<label className="text-sm text-gray-400 mb-1 block">
								Output Size
							</label>
							<Listbox
								value={size}
								onChange={setSize}
								options={sizeOptions}
							/>
						</div>

						{mode === "color" && (
							<div>
								<label className="text-sm text-gray-400 mb-1 block">
									Background Color
								</label>
								<div className="flex gap-2">
									<input
										type="color"
										value={bgColor}
										onChange={(e) =>
											setBgColor(e.target.value)
										}
										className="w-12 h-10 bg-transparent border border-white/20 rounded-lg cursor-pointer"
									/>
									<input
										type="text"
										value={bgColor}
										onChange={(e) =>
											setBgColor(e.target.value)
										}
										className="flex-1 bg-white/10 border border-white/20 rounded-lg px-4 py-2 text-white focus:border-brand"
									/>
								</div>
							</div>
						)}
					</div>

					<button
						type="button"
						onClick={processImage}
						disabled={!file || processing}
						className="w-full py-3 bg-brand text-white font-medium rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-brand/90 transition-colors"
					>
						{processing ? "Processing..." : "Generate Square"}
					</button>
				</div>

				<ImagePreview
					url={previewUrl}
					alt="Original"
				/>
			</div>

			{/* Result Section */}
			<div className="bg-white/5 backdrop-blur-lg rounded-2xl p-6 border border-white/10">
				<h2 className="text-xl font-semibold text-white mb-6">
					Result
				</h2>

				<ImagePreview
					url={resultUrl}
					alt="Result"
				/>

				{resultUrl && (
					<button
						type="button"
						onClick={download}
						className="w-full mt-4 py-3 bg-white/10 text-white font-medium rounded-xl hover:bg-white/20 transition-colors flex items-center justify-center"
					>
						<Download className="w-5 h-5 mr-2" />
						Download Image
					</button>
				)}
			</div>
		</div>
	);
}
