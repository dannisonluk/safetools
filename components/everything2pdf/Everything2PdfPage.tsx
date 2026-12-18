"use client";

import React, {
	useCallback,
	useEffect,
	useRef,
	useState,
	type ChangeEvent,
} from "react";
import {
	ChevronDown,
	ChevronUp,
	Download,
	FilePlus2,
	FileText,
	GripVertical,
	Image as ImageIcon,
	Loader2,
	Trash2,
	X,
} from "lucide-react";
import {
	closestCenter,
	DndContext,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
	type DragEndEvent,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import ErrorBanner from "@/components/shared/ErrorBanner";
import { useFileHandoff } from "@/components/shared/FileHandoffProvider";
import SegmentedControl from "@/components/shared/SegmentedControl";
import SendToToolMenu from "@/components/shared/SendToToolMenu";
import ToolHeader from "@/components/shared/ToolHeader";
import { useFileDrop } from "@/hooks/useFileDrop";
import {
	combineEverythingToPdf,
	downloadBlob,
	isImageFile,
	isSupportedFile,
	type ImagePageSize,
} from "@/utils/everything2pdf/converter";
import { formatFileSize } from "@/utils/shared/format";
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
	index,
	onRemove,
	onMove,
	isFirst,
	isLast,
}: {
	item: UploadItem;
	index: number;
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
		<div
			ref={setNodeRef}
			style={style}
			className="flex items-center justify-between gap-2 rounded-md border border-neutral-800 bg-[#0c0c0e] px-3 py-2.5 transition-colors hover:border-neutral-700"
		>
			<div
				className="flex min-w-0 flex-1 cursor-grab items-center gap-3 active:cursor-grabbing"
				{...attributes}
				{...listeners}
			>
				<GripVertical className="h-4 w-4 shrink-0 text-neutral-600" />
				<span className="w-5 shrink-0 font-mono text-xs text-neutral-500">
					{String(index + 1).padStart(2, "0")}
				</span>
				{item.kind === "image" && item.previewUrl ? (
					// Object URL preview generated locally in the browser; Next Image optimization does not apply.
					// eslint-disable-next-line @next/next/no-img-element
					<img
						src={item.previewUrl}
						alt={item.name}
						className="h-8 w-8 shrink-0 rounded border border-neutral-800 object-cover"
					/>
				) : item.kind === "image" ? (
					<ImageIcon className="h-4 w-4 shrink-0 text-neutral-400" />
				) : (
					<FileText className="h-4 w-4 shrink-0 text-neutral-400" />
				)}
				<div className="min-w-0">
					<div className="flex items-center gap-2">
						<p className="truncate text-sm text-white">
							{item.name}
						</p>
						<span className="shrink-0 rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] uppercase text-neutral-400">
							{item.kind}
						</span>
					</div>
					<p className="font-mono text-xs text-neutral-500">
						{formatFileSize(item.size)}
					</p>
				</div>
			</div>

			<div className="flex shrink-0 items-center gap-0.5">
				<button
					type="button"
					onClick={() => onMove(item.id, "up")}
					disabled={isFirst}
					aria-label={`Move ${item.name} up`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
				>
					<ChevronUp className="h-4 w-4" />
				</button>
				<button
					type="button"
					onClick={() => onMove(item.id, "down")}
					disabled={isLast}
					aria-label={`Move ${item.name} down`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
				>
					<ChevronDown className="h-4 w-4" />
				</button>
				<button
					type="button"
					onClick={() => onRemove(item.id)}
					aria-label={`Remove ${item.name}`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
				>
					<X className="h-4 w-4" />
				</button>
			</div>
		</div>
	);
}

const PAGE_SIZE_OPTIONS: ReadonlyArray<{
	value: ImagePageSize;
	label: string;
}> = [
	{ value: "a4", label: "Fit to A4" },
	{ value: "original", label: "Original size" },
];

export default function Everything2PdfPage() {
	const [items, setItems] = useState<UploadItem[]>([]);
	const [imagePageSize, setImagePageSize] = useState<ImagePageSize>("a4");
	const [processing, setProcessing] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [lastResult, setLastResult] = useState<{
		blob: Blob;
		filename: string;
	} | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const itemsRef = useRef<UploadItem[]>([]);
	const { consumeFile } = useFileHandoff();

	const sensors = useSensors(
		useSensor(PointerSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		})
	);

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
				setLastResult(null);
			}
		},
		[items.length]
	);

	// Accept a PDF passed from another tool in memory.
	useEffect(() => {
		const handedOff = consumeFile("everything2pdf");
		if (!handedOff) return;
		queueMicrotask(() => handleFiles([handedOff]));
	}, [consumeFile, handleFiles]);

	const { dragActive, dropHandlers } = useFileDrop({
		onFiles: handleFiles,
		disabled: processing,
	});

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			if (e.target.files) {
				handleFiles(Array.from(e.target.files));
				e.target.value = "";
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

	const hasImages = items.some((item) => item.kind === "image");
	const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
	const outputFilename = hasImages ? "everything2pdf.pdf" : "combined.pdf";
	const onlyPdfs = items.length > 0 && !hasImages;
	const actionDisabled = processing || (onlyPdfs && items.length < 2);

	const handleCombine = useCallback(async () => {
		if (items.length < 1) return;
		setProcessing(true);
		setErrorMessage(null);
		try {
			const pdfBlob = await combineEverythingToPdf(
				items.map((item) => item.file),
				imagePageSize
			);
			downloadBlob(pdfBlob, outputFilename);
			setLastResult({ blob: pdfBlob, filename: outputFilename });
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
	}, [items, imagePageSize, outputFilename]);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over || active.id === over.id) return;
		setItems((prev) => {
			const oldIndex = prev.findIndex((f) => f.id === active.id);
			const newIndex = prev.findIndex((f) => f.id === over.id);
			return arrayMove(prev, oldIndex, newIndex);
		});
	};

	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<ToolHeader
					title="Everything2PDF"
					description="Merge multiple PDFs or combine images and PDFs into a single document. Drag rows or use arrow controls to reorder before export."
				/>

				{/* Dropzone */}
				<div
					{...dropHandlers}
					className={`rounded-lg border border-dashed p-8 text-center transition-colors ${
						dragActive
							? "border-brand bg-brand/10"
							: "border-neutral-700 bg-[#0a0a0c] hover:border-neutral-500"
					}`}
				>
					<input
						ref={fileInputRef}
						type="file"
						multiple
						accept="application/pdf,image/*"
						onChange={handleFileSelect}
						className="hidden"
					/>
					<FilePlus2 className="mx-auto mb-3 h-7 w-7 text-neutral-500" />
					<p className="text-sm font-medium text-white">
						Drop images or PDF files here
					</p>
					<p className="mt-1 text-xs text-neutral-500">
						PDF, PNG, JPG, WebP, GIF, BMP, SVG · Up to{" "}
						{MAX_FILES_PER_TOOL} files
					</p>
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90"
					>
						Select files
					</button>
				</div>

				{errorMessage && (
					<ErrorBanner
						message={errorMessage}
						onDismiss={() => setErrorMessage(null)}
						className="mt-4"
					/>
				)}

				{/* Image Page Size Option — shown only when images are queued */}
				{hasImages && (
					<div className="mt-6 flex flex-col gap-3 rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<p className="text-sm font-medium text-white">
								Image page size
							</p>
							<p className="text-xs text-neutral-500">
								Choose how images are scaled onto output pages
							</p>
						</div>
						<SegmentedControl
							label="Image page size"
							value={imagePageSize}
							options={PAGE_SIZE_OPTIONS}
							onChange={setImagePageSize}
						/>
					</div>
				)}

				{items.length > 0 && (
					<div className="mt-8">
						<div className="mb-3 flex items-center justify-between gap-2">
							<p className="font-mono text-xs text-neutral-400">
								{items.length} file
								{items.length !== 1 ? "s" : ""} ·{" "}
								{formatFileSize(totalBytes)}
							</p>
							<button
								type="button"
								onClick={handleClearAll}
								className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-neutral-900 hover:text-red-300"
							>
								<Trash2 className="h-3.5 w-3.5" />
								<span>Clear all</span>
							</button>
						</div>

						<DndContext
							sensors={sensors}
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
											index={index}
											onRemove={handleRemove}
											onMove={handleMove}
											isFirst={index === 0}
											isLast={index === items.length - 1}
										/>
									))}
								</div>
							</SortableContext>
						</DndContext>

						<div className="mt-6 flex flex-col gap-3 border-t border-neutral-800 pt-5 sm:flex-row sm:items-center sm:justify-between">
							<div className="flex flex-wrap items-center gap-2">
								{lastResult && !processing && (
									<>
										<span className="font-mono text-xs text-neutral-400">
											Saved {lastResult.filename} (
											{formatFileSize(
												lastResult.blob.size
											)}
											)
										</span>
										<SendToToolMenu
											targets={[
												"pdfslicer",
												"pdfredactor",
												"metadatacleaner",
												"watermark",
												"protectpdf",
											]}
											align="left"
											getFile={() =>
												new File(
													[lastResult.blob],
													lastResult.filename,
													{ type: "application/pdf" }
												)
											}
										/>
									</>
								)}
							</div>
							<button
								type="button"
								onClick={handleCombine}
								disabled={actionDisabled}
								className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
							>
								{processing ? (
									<>
										<Loader2 className="h-4 w-4 animate-spin" />
										<span>
											{onlyPdfs
												? "Merging..."
												: "Building PDF..."}
										</span>
									</>
								) : (
									<>
										<Download className="h-4 w-4" />
										<span>
											{onlyPdfs
												? items.length < 2
													? "Add one more PDF"
													: `Combine ${items.length} PDFs`
												: `Create PDF (${items.length} ${
														items.length === 1
															? "file"
															: "files"
													})`}
										</span>
									</>
								)}
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
