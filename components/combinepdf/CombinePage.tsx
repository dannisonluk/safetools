"use client";

import React, { useCallback, useRef, useState, type ChangeEvent } from "react";
import {
	ChevronDown,
	ChevronUp,
	Download,
	FileText,
	GripVertical,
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
import ToolHeader from "@/components/shared/ToolHeader";
import { useFileDrop } from "@/hooks/useFileDrop";
import { combinePDFs, downloadBlob } from "@/utils/combinepdf/pdfCombiner";
import { isPdfFile } from "@/utils/shared/fileTypes";
import { formatFileSize } from "@/utils/shared/format";
import {
	assertFileSize,
	InputLimitError,
	MAX_FILES_PER_TOOL,
} from "@/utils/shared/limits";

interface PDFFile {
	id: string;
	file: File;
	name: string;
	size: number;
}

function SortableFile({
	file,
	index,
	onRemove,
	onMove,
	isFirst,
	isLast,
}: {
	file: PDFFile;
	index: number;
	onRemove: (id: string) => void;
	onMove: (id: string, direction: "up" | "down") => void;
	isFirst: boolean;
	isLast: boolean;
}) {
	const { attributes, listeners, setNodeRef, transform, transition } =
		useSortable({ id: file.id });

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
				<FileText className="h-4 w-4 shrink-0 text-neutral-400" />
				<div className="min-w-0">
					<p className="truncate text-sm text-white">{file.name}</p>
					<p className="font-mono text-xs text-neutral-500">
						{formatFileSize(file.size)}
					</p>
				</div>
			</div>

			<div className="flex shrink-0 items-center gap-0.5">
				<button
					type="button"
					onClick={() => onMove(file.id, "up")}
					disabled={isFirst}
					aria-label={`Move ${file.name} up`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
				>
					<ChevronUp className="h-4 w-4" />
				</button>
				<button
					type="button"
					onClick={() => onMove(file.id, "down")}
					disabled={isLast}
					aria-label={`Move ${file.name} down`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
				>
					<ChevronDown className="h-4 w-4" />
				</button>
				<button
					type="button"
					onClick={() => onRemove(file.id)}
					aria-label={`Remove ${file.name}`}
					className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
				>
					<X className="h-4 w-4" />
				</button>
			</div>
		</div>
	);
}

export default function CombinePage() {
	const [files, setFiles] = useState<PDFFile[]>([]);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const sensors = useSensors(
		useSensor(PointerSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		})
	);

	const handleFiles = useCallback(
		(newFiles: File[]) => {
			const pdfFiles = newFiles.filter(isPdfFile);
			if (pdfFiles.length === 0) {
				if (newFiles.length > 0) {
					setError("Only PDF files can be combined.");
				}
				return;
			}

			const accepted: PDFFile[] = [];
			const problems: string[] = [];
			for (const file of pdfFiles) {
				if (files.length + accepted.length >= MAX_FILES_PER_TOOL) {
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
				accepted.push({
					id: crypto.randomUUID(),
					file,
					name: file.name,
					size: file.size,
				});
			}

			if (accepted.length > 0) {
				setFiles((prev) => [...prev, ...accepted]);
			}
			setError(problems.length > 0 ? problems.join(" ") : null);
		},
		[files.length]
	);

	const { dragActive, dropHandlers } = useFileDrop({
		onFiles: handleFiles,
		disabled: processing,
	});

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			if (e.target.files) {
				handleFiles(Array.from(e.target.files));
			}
			e.target.value = "";
		},
		[handleFiles]
	);

	const handleRemove = useCallback((id: string) => {
		setFiles((prev) => prev.filter((f) => f.id !== id));
	}, []);

	const handleMove = useCallback((id: string, direction: "up" | "down") => {
		setFiles((prev) => {
			const index = prev.findIndex((f) => f.id === id);
			if (index === -1) return prev;
			const newIndex = direction === "up" ? index - 1 : index + 1;
			if (newIndex < 0 || newIndex >= prev.length) return prev;
			return arrayMove(prev, index, newIndex);
		});
	}, []);

	const handleCombine = useCallback(async () => {
		if (files.length < 2) return;
		setProcessing(true);
		setError(null);
		try {
			const pdfBlob = await combinePDFs(files.map((f) => f.file));
			downloadBlob(pdfBlob, "combined.pdf");
		} catch (err) {
			console.error("Error combining PDFs:", err);
			if (err instanceof InputLimitError) {
				setError(err.message);
			} else {
				setError("Failed to combine PDFs. Please try again.");
			}
		} finally {
			setProcessing(false);
		}
	}, [files]);

	const handleClearAll = useCallback(() => {
		setFiles([]);
		setError(null);
	}, []);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over || active.id === over.id) return;
		setFiles((prev) => {
			const oldIndex = prev.findIndex((f) => f.id === active.id);
			const newIndex = prev.findIndex((f) => f.id === over.id);
			return arrayMove(prev, oldIndex, newIndex);
		});
	};

	const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<ToolHeader
					title="CombinePDF"
					description="Merge multiple PDF files into one document. Drag rows or use the arrow buttons to set the output order."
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
						accept="application/pdf"
						onChange={handleFileSelect}
						className="hidden"
					/>
					<FileText className="mx-auto mb-3 h-7 w-7 text-neutral-500" />
					<p className="text-sm font-medium text-white">
						Drop PDF files here
					</p>
					<p className="mt-1 text-xs text-neutral-500">
						Up to {MAX_FILES_PER_TOOL} files per batch
					</p>
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90"
					>
						Select files
					</button>
				</div>

				{error && (
					<ErrorBanner
						message={error}
						onDismiss={() => setError(null)}
						className="mt-4"
					/>
				)}

				{files.length > 0 && (
					<div className="mt-8">
						<div className="mb-3 flex items-center justify-between gap-2">
							<p className="font-mono text-xs text-neutral-400">
								{files.length} file
								{files.length !== 1 ? "s" : ""} ·{" "}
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
								items={files.map((f) => f.id)}
								strategy={verticalListSortingStrategy}
							>
								<div className="space-y-2">
									{files.map((file, index) => (
										<SortableFile
											key={file.id}
											file={file}
											index={index}
											onRemove={handleRemove}
											onMove={handleMove}
											isFirst={index === 0}
											isLast={index === files.length - 1}
										/>
									))}
								</div>
							</SortableContext>
						</DndContext>

						<div className="mt-6 flex items-center justify-end gap-3 border-t border-neutral-800 pt-5">
							<button
								type="button"
								onClick={handleCombine}
								disabled={files.length < 2 || processing}
								className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
							>
								{processing ? (
									<>
										<Loader2 className="h-4 w-4 animate-spin" />
										<span>Merging...</span>
									</>
								) : (
									<>
										<Download className="h-4 w-4" />
										<span>
											{files.length < 2
												? "Add one more PDF"
												: `Combine ${files.length} PDFs`}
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
