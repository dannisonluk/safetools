"use client";

import React, {
	useState,
	useCallback,
	useRef,
	useEffect,
	ChangeEvent,
	DragEvent,
} from "react";
import { motion } from "framer-motion";
import {
	Download,
	FileText,
	Image as ImageIcon,
	Shield,
	X,
	ChevronUp,
	ChevronDown,
	FilePlus2,
	Trash2,
} from "lucide-react";
import { DragEndEvent, DndContext, closestCenter } from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import {
	combineEverythingToPdf,
	downloadBlob,
	isImageFile,
	isSupportedFile,
	ImagePageSize,
} from "@/utils/everything2pdf/converter";
import {
	assertFileSize,
	InputLimitError,
	MAX_FILES_PER_TOOL,
} from "@/utils/shared/limits";

interface UploadItem {
	id: string;
	file: File;
	name: string;
	size: number;
	kind: "pdf" | "image";
	previewUrl?: string;
}

function SortableItem({
	item,
	onRemove,
	onMove,
	isFirst,
	isLast,
}: {
	item: UploadItem;
	onRemove: (id: string) => void;
	onMove: (id: string, direction: "up" | "down") => void;
	isFirst: boolean;
	isLast: boolean;
}) {
	const { attributes, listeners, setNodeRef, transform, transition } =
		useSortable({ id: item.id });

	const style = {
		transform: CSS.Transform.toString(transform),
		transition,
	};

	return (
		<motion.div
			ref={setNodeRef}
			style={style}
			className="bg-black/30 rounded-lg p-3 flex items-center justify-between group border border-gray-500/60"
			initial={{ opacity: 0, x: -20 }}
			animate={{ opacity: 1, x: 0 }}
		>
			<div
				className="flex items-center flex-1 min-w-0 pr-2 cursor-grab active:cursor-grabbing"
				{...attributes}
				{...listeners}
			>
				{item.kind === "image" && item.previewUrl ? (
					<img
						src={item.previewUrl}
						alt={item.name}
						className="w-9 h-9 rounded object-cover mr-3 flex-shrink-0 border border-white/10"
					/>
				) : item.kind === "image" ? (
					<ImageIcon className="w-5 h-5 text-brand mr-3 flex-shrink-0" />
				) : (
					<FileText className="w-5 h-5 text-brand mr-3 flex-shrink-0" />
				)}
				<div className="min-w-0">
					<div className="flex items-center gap-2">
						<p className="text-white text-sm truncate">{item.name}</p>
						<span
							className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded ${
								item.kind === "image"
									? "bg-brand/20 text-gray-200"
									: "bg-brand/20 text-gray-200"
							}`}
						>
							{item.kind}
						</span>
					</div>
					<p className="text-gray-400 text-xs">
						{(item.size / 1024).toFixed(1)} KB
					</p>
				</div>
			</div>

			<div className="flex items-center space-x-2 flex-shrink-0">
				<button
					type="button"
					onClick={() => onMove(item.id, "up")}
					disabled={isFirst}
					className="p-1 text-gray-400 hover:text-brand disabled:opacity-30"
					aria-label="Move up"
				>
					<ChevronUp className="w-4 h-4" />
				</button>
				<button
					type="button"
					onClick={() => onMove(item.id, "down")}
					disabled={isLast}
					className="p-1 text-gray-400 hover:text-brand disabled:opacity-30"
					aria-label="Move down"
				>
					<ChevronDown className="w-4 h-4" />
				</button>
				<button
					type="button"
					onClick={() => onRemove(item.id)}
					className="p-1 text-gray-400 hover:text-red-400"
					aria-label="Remove file"
				>
					<X className="w-4 h-4" />
				</button>
			</div>
		</motion.div>
	);
}

export default function Everything2PdfPage() {
	const [items, setItems] = useState<UploadItem[]>([]);
	const [imagePageSize, setImagePageSize] = useState<ImagePageSize>("a4");
	const [processing, setProcessing] = useState(false);
	const [dragActive, setDragActive] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const itemsRef = useRef<UploadItem[]>([]);

	useEffect(() => {
		itemsRef.current = items;
	}, [items]);

	useEffect(() => {
		return () => {
			for (const item of itemsRef.current) {
				if (item.previewUrl) {
					URL.revokeObjectURL(item.previewUrl);
				}
			}
		};
	}, []);

	const handleFiles = useCallback(
		(newFiles: File[]) => {
			const supported = newFiles.filter(isSupportedFile);
			const unsupportedCount = newFiles.length - supported.length;
			const problems: string[] = [];

			if (unsupportedCount > 0) {
				problems.push(
					`Skipped ${unsupportedCount} unsupported file${
						unsupportedCount > 1 ? "s" : ""
					}. Only PDF and image files (PNG, JPG, WebP, GIF, BMP, SVG) are supported.`
				);
			}

			const accepted: UploadItem[] = [];
			for (const file of supported) {
				if (items.length + accepted.length >= MAX_FILES_PER_TOOL) {
					problems.push(
						`Only the first ${MAX_FILES_PER_TOOL} files were added.`
					);
					break;
				}
				try {
					assertFileSize(file);
				} catch (err) {
					problems.push(
						err instanceof Error
							? err.message
							: `"${file.name}" could not be added.`
					);
					continue;
				}
				const isImg = isImageFile(file);
				accepted.push({
					id: crypto.randomUUID(),
					file,
					name: file.name,
					size: file.size,
					kind: isImg ? "image" : "pdf",
					previewUrl: isImg ? URL.createObjectURL(file) : undefined,
				});
			}

			setErrorMessage(
				problems.length > 0 ? problems.join(" ") : null
			);
			if (accepted.length > 0) {
				setItems((prev) => [...prev, ...accepted]);
			}
		},
		[items.length]
	);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			if (e.target.files) {
				handleFiles(Array.from(e.target.files));
				e.target.value = "";
			}
		},
		[handleFiles]
	);

	const handleDrag = useCallback((e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		e.stopPropagation();
		setDragActive(e.type === "dragenter" || e.type === "dragover");
	}, []);

	const handleDrop = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			e.preventDefault();
			e.stopPropagation();
			setDragActive(false);
			if (e.dataTransfer.files) {
				handleFiles(Array.from(e.dataTransfer.files));
			}
		},
		[handleFiles]
	);

	const handleRemove = useCallback((id: string) => {
		setItems((prev) => {
			const target = prev.find((item) => item.id === id);
			if (target?.previewUrl) {
				URL.revokeObjectURL(target.previewUrl);
			}
			return prev.filter((item) => item.id !== id);
		});
	}, []);

	const handleClearAll = useCallback(() => {
		setItems((prev) => {
			for (const item of prev) {
				if (item.previewUrl) {
					URL.revokeObjectURL(item.previewUrl);
				}
			}
			return [];
		});
		setErrorMessage(null);
	}, []);

	const handleMove = useCallback((id: string, direction: "up" | "down") => {
		setItems((prev) => {
			const index = prev.findIndex((item) => item.id === id);
			if (index === -1) return prev;

			const newIndex = direction === "up" ? index - 1 : index + 1;
			if (newIndex < 0 || newIndex >= prev.length) return prev;

			return arrayMove(prev, index, newIndex);
		});
	}, []);

	const handleCombine = useCallback(async () => {
		if (items.length < 1) return;
		setProcessing(true);
		setErrorMessage(null);
		try {
			const pdfBlob = await combineEverythingToPdf(
				items.map((item) => item.file),
				imagePageSize
			);
			downloadBlob(pdfBlob, "everything2pdf.pdf");
		} catch (err) {
			console.error("Error converting/combining files:", err);
			if (err instanceof InputLimitError) {
				setErrorMessage(err.message);
			} else {
				setErrorMessage(
					"Failed to create PDF. Please verify your files are valid PDFs or images and try again."
				);
			}
		} finally {
			setProcessing(false);
		}
	}, [items, imagePageSize]);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over) return;

		if (active.id !== over.id) {
			setItems((prev) => {
				const oldIndex = prev.findIndex((f) => f.id === active.id);
				const newIndex = prev.findIndex((f) => f.id === over.id);
				return arrayMove(prev, oldIndex, newIndex);
			});
		}
	};

	const hasImages = items.some((item) => item.kind === "image");

	return (
		<div className="min-h-[calc(100vh-64px)] bg-black">
			<div className="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
				{/* Header */}
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="mb-8"
				>
					<h1 className="text-4xl font-bold text-white mb-2">
						Everything2PDF
					</h1>
					<p className="text-gray-400">
						Merge images and PDFs into a single PDF document -
						completely private and secure
					</p>
				</motion.div>

				{/* Privacy Badge */}
				<motion.div
					initial={{ opacity: 0, scale: 0.9 }}
					animate={{ opacity: 1, scale: 1 }}
					className="mb-6 inline-flex items-center bg-brand/10 rounded-xl px-4 py-2 border border-brand/20"
				>
					<Shield className="w-4 h-4 text-brand mr-2" />
					<span className="text-sm text-gray-200">
						Processing locally • No uploads • No AI training
					</span>
				</motion.div>

				{/* Upload Section */}
				<div
					className={`border-2 border-dashed rounded-xl p-8 text-center transition-all ${
						dragActive
							? "border-brand bg-brand/10"
							: "border-white/20 hover:border-brand/50"
					}`}
					onDragEnter={handleDrag}
					onDragLeave={handleDrag}
					onDragOver={handleDrag}
					onDrop={handleDrop}
				>
					<input
						ref={fileInputRef}
						type="file"
						multiple
						accept="application/pdf,image/*"
						onChange={handleFileSelect}
						className="hidden"
					/>
					<FilePlus2 className="w-12 h-12 text-gray-400 mx-auto mb-4" />
					<p className="text-white mb-2">
						Drag & drop images or PDF files here
					</p>
					<p className="text-gray-400 text-sm mb-4">
						Supports PDF, PNG, JPG, WebP, GIF, BMP, SVG
					</p>
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						className="px-6 py-2 bg-brand text-white font-medium rounded-lg hover:bg-brand/90 transition-colors"
					>
						Browse Files
					</button>
				</div>

				{/* Error Banner */}
				{errorMessage && (
					<div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
						{errorMessage}
					</div>
				)}

				{/* Image Page Size Option */}
				<div className="mt-6 bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
					<div>
						<p className="text-sm font-medium text-white">
							Image Page Size
						</p>
						<p className="text-xs text-gray-400">
							{hasImages
								? "Choose how images are sized in the output PDF"
								: "Applies when converting uploaded images"}
						</p>
					</div>
					<div className="inline-flex rounded-lg bg-black/50 p-1 border border-white/10">
						<button
							type="button"
							onClick={() => setImagePageSize("a4")}
							className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
								imagePageSize === "a4"
									? "bg-brand text-white"
									: "text-gray-400 hover:text-white"
							}`}
						>
							Fit to A4
						</button>
						<button
							type="button"
							onClick={() => setImagePageSize("original")}
							className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
								imagePageSize === "original"
									? "bg-brand text-white"
									: "text-gray-400 hover:text-white"
							}`}
						>
							Original Size
						</button>
					</div>
				</div>

				{/* File List */}
				{items.length > 0 && (
					<div className="mt-6 space-y-2">
						<div className="flex items-center justify-between mb-2">
							<p className="text-sm text-gray-400">
								{items.length} file
								{items.length !== 1 ? "s" : ""} selected{" "}
								<span className="text-white font-bold">
									(Drag or use arrows to change sequence)
								</span>
							</p>
							<button
								type="button"
								onClick={handleClearAll}
								className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-red-400 transition-colors"
							>
								<Trash2 className="w-3.5 h-3.5" />
								Clear all
							</button>
						</div>
						<DndContext
							collisionDetection={closestCenter}
							onDragEnd={handleDragEnd}
						>
							<SortableContext
								items={items.map((f) => f.id)}
								strategy={verticalListSortingStrategy}
							>
								<div className="space-y-2">
									{items.map((item, index) => (
										<SortableItem
											key={item.id}
											item={item}
											onRemove={handleRemove}
											onMove={handleMove}
											isFirst={index === 0}
											isLast={index === items.length - 1}
										/>
									))}
								</div>
							</SortableContext>
						</DndContext>
					</div>
				)}

				{/* Action Button */}
				{items.length > 0 && (
					<div className="mt-6">
						<button
							type="button"
							onClick={handleCombine}
							disabled={processing}
							className="w-full py-3 bg-brand text-white font-medium rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-brand/90 transition-colors flex items-center justify-center"
						>
							{processing ? (
								<>
									<Download className="w-5 h-5 mr-2 animate-spin" />
									Processing...
								</>
							) : (
								<>
									<Download className="w-5 h-5 mr-2" />
									Convert &amp; Combine {items.length}{" "}
									{items.length === 1 ? "File" : "Files"}
								</>
							)}
						</button>
					</div>
				)}

				{/* Privacy Reminder */}
				<motion.div
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ delay: 0.5 }}
					className="mt-12 text-center"
				>
					<div className="inline-flex items-center text-sm text-gray-400">
						<Shield className="w-4 h-4 mr-2" />
						All processing happens locally • Your documents never
						leave your device
					</div>
				</motion.div>
			</div>
		</div>
	);
}
