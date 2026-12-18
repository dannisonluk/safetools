"use client";

import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ChangeEvent,
} from "react";
import {
	Download,
	Eraser,
	FileArchive,
	FileSearch,
	Loader2,
	Plus,
	Trash2,
} from "lucide-react";

import DropOverlay from "@/components/shared/DropOverlay";
import ErrorBanner from "@/components/shared/ErrorBanner";
import { useFileHandoff } from "@/components/shared/FileHandoffProvider";
import ToolHeader from "@/components/shared/ToolHeader";
import { useFileDrop } from "@/hooks/useFileDrop";
import {
	buildZip,
	cleanFile,
	MetadataError,
	scanFile,
	uniqueNames,
	type CleanResult,
} from "@/utils/metadatacleaner";
import { downloadBlob } from "@/utils/shared/download";
import {
	formatLimitBytes,
	InputLimitError,
	MAX_FILE_SIZE_BYTES,
	MAX_FILES_PER_TOOL,
} from "@/utils/shared/limits";
import MetadataItemCard, { type CleanerItem } from "./MetadataItemCard";

function describeError(err: unknown, fallback: string): string {
	if (err instanceof MetadataError || err instanceof InputLimitError) {
		return err.message;
	}
	return fallback;
}

export default function MetadataCleanerPage() {
	const [items, setItems] = useState<CleanerItem[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [removeAttachments, setRemoveAttachments] = useState(false);
	const [busy, setBusy] = useState(false);
	const [zipping, setZipping] = useState(false);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const idRef = useRef(0);
	const runRef = useRef(0);
	const { consumeFile } = useFileHandoff();

	// Invalidate any in-flight scan/clean loop when the page unmounts.
	useEffect(() => {
		return () => {
			runRef.current += 1;
		};
	}, []);

	const updateItem = useCallback(
		(id: string, patch: Partial<CleanerItem>) => {
			setItems((prev) =>
				prev.map((item) =>
					item.id === id ? { ...item, ...patch } : item,
				),
			);
		},
		[],
	);

	const addFiles = useCallback(
		(incoming: File[]) => {
			if (incoming.length === 0) return;
			setError(null);

			const room = MAX_FILES_PER_TOOL - items.length;
			if (room <= 0) {
				setError(
					`Too many files. A maximum of ${MAX_FILES_PER_TOOL} files can be processed at once.`,
				);
				return;
			}
			const accepted = incoming.slice(0, room);
			if (incoming.length > room) {
				setError(
					`Only ${room} more file${room === 1 ? "" : "s"} can be added — the limit is ${MAX_FILES_PER_TOOL} files at once.`,
				);
			}

			const newItems: CleanerItem[] = accepted.map((file) => ({
				id: `item-${++idRef.current}`,
				file,
				status: "scanning",
			}));
			setItems((prev) => [...prev, ...newItems]);

			const token = runRef.current;
			void (async () => {
				for (const item of newItems) {
					if (runRef.current !== token) return;
					try {
						const scan = await scanFile(item.file);
						if (runRef.current !== token) return;
						updateItem(item.id, { status: "ready", scan });
					} catch (err) {
						if (runRef.current !== token) return;
						updateItem(item.id, {
							status: "error",
							error: describeError(
								err,
								"Could not read this file. Make sure it isn't damaged and try again.",
							),
						});
					}
					// Let the browser paint the updated row between files.
					await new Promise<void>((resolve) => {
						window.setTimeout(resolve, 0);
					});
				}
			})();
		},
		[items.length, updateItem],
	);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const picked = Array.from(e.target.files ?? []);
			e.target.value = "";
			if (picked.length > 0) addFiles(picked);
		},
		[addFiles],
	);

	// Accept a PDF passed from another tool in memory.
	useEffect(() => {
		const handedOff = consumeFile("metadatacleaner");
		if (!handedOff) return;
		queueMicrotask(() => addFiles([handedOff]));
	}, [consumeFile, addFiles]);

	const { dragActive, dropHandlers } = useFileDrop({
		onFiles: addFiles,
		disabled: busy,
	});

	const handleRemoveItem = useCallback((id: string) => {
		setItems((prev) => prev.filter((item) => item.id !== id));
	}, []);

	const handleReset = useCallback(() => {
		runRef.current += 1;
		setItems([]);
		setError(null);
		setBusy(false);
		setZipping(false);
		setRemoveAttachments(false);
	}, []);

	const handleClean = useCallback(async () => {
		const pending = items.filter((item) => item.status === "ready");
		if (pending.length === 0 || busy) return;
		setBusy(true);
		setError(null);
		const token = runRef.current;

		for (const item of pending) {
			if (runRef.current !== token) return;
			updateItem(item.id, { status: "cleaning", error: undefined });
			await new Promise<void>((resolve) => {
				window.setTimeout(resolve, 0);
			});
			try {
				const result = await cleanFile(item.file, {
					removeAttachments,
				});
				if (runRef.current !== token) return;
				updateItem(item.id, { status: "done", result });
			} catch (err) {
				if (runRef.current !== token) return;
				updateItem(item.id, {
					status: "error",
					error: describeError(
						err,
						"Could not clean this file. Please try again.",
					),
				});
			}
		}
		if (runRef.current === token) setBusy(false);
	}, [busy, items, removeAttachments, updateItem]);

	const doneItems = useMemo(
		() =>
			items.filter(
				(item): item is CleanerItem & { result: CleanResult } =>
					item.status === "done" && item.result !== undefined,
			),
		[items],
	);

	const handleDownloadAll = useCallback(async () => {
		if (doneItems.length === 0 || zipping) return;
		if (doneItems.length === 1) {
			const only = doneItems[0].result;
			downloadBlob(only.blob, only.name);
			return;
		}
		setZipping(true);
		setError(null);
		try {
			const names = uniqueNames(doneItems.map((item) => item.result.name));
			const entries = await Promise.all(
				doneItems.map(async (item, index) => ({
					name: names[index],
					data: new Uint8Array(await item.result.blob.arrayBuffer()),
				})),
			);
			const blob = await buildZip(entries);
			downloadBlob(blob, "safetools-cleaned.zip");
		} catch (err) {
			console.error("Failed to build zip:", err);
			setError(
				"Could not build the zip archive. Download the files individually instead.",
			);
		} finally {
			setZipping(false);
		}
	}, [doneItems, zipping]);

	const scanningCount = items.filter((i) => i.status === "scanning").length;
	const readyCount = items.filter((i) => i.status === "ready").length;
	const doneCount = doneItems.length;
	const totalFindings = items.reduce(
		(sum, item) => sum + (item.scan?.findings.length ?? 0),
		0,
	);
	const attachmentCount = items.reduce(
		(sum, item) => sum + (item.scan?.attachments?.length ?? 0),
		0,
	);
	const anyBusy = busy || items.some((i) => i.status === "cleaning");

	let statusLine: string;
	if (anyBusy) {
		statusLine = `Removing metadata… ${doneCount} of ${items.length} done`;
	} else if (scanningCount > 0) {
		statusLine = `Scanning ${scanningCount} file${scanningCount === 1 ? "" : "s"}…`;
	} else if (doneCount > 0 && readyCount === 0) {
		statusLine = `${doneCount} file${doneCount === 1 ? "" : "s"} cleaned`;
	} else {
		statusLine = `${readyCount} file${readyCount === 1 ? "" : "s"} ready · ${totalFindings} detail${totalFindings === 1 ? "" : "s"} found`;
	}

	return (
		<div
			className="relative min-h-[calc(100vh-4rem)] bg-black"
			{...dropHandlers}
		>
			<DropOverlay
				active={dragActive}
				label="Drop files to check their metadata"
				icon={FileSearch}
			/>

			<input
				ref={fileInputRef}
				type="file"
				multiple
				accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
				onChange={handleFileSelect}
				className="hidden"
			/>

			<div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<ToolHeader
					title="Metadata Cleaner"
					description="Inspect and strip EXIF, GPS, XMP, and PDF document metadata locally without re-encoding images."
				/>

				{error && (
					<ErrorBanner
						message={error}
						onDismiss={() => setError(null)}
						className="mb-4"
					/>
				)}

				{items.length === 0 ? (
					<div
						className={`rounded-lg border border-dashed p-8 text-center transition-colors ${
							dragActive
								? "border-brand bg-brand/10"
								: "border-neutral-700 bg-[#0a0a0c] hover:border-neutral-500"
						}`}
					>
						<FileSearch className="mx-auto mb-3 h-7 w-7 text-neutral-500" />
						<p className="text-sm font-medium text-white">
							Drop photos or PDFs here
						</p>
						<p className="mt-1 text-xs text-neutral-500">
							JPEG, PNG, WebP and PDF · up to {MAX_FILES_PER_TOOL}{" "}
							files · {formatLimitBytes(MAX_FILE_SIZE_BYTES)} each
						</p>
						<button
							type="button"
							onClick={() => fileInputRef.current?.click()}
							className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90"
						>
							Select files
						</button>
					</div>
				) : (
					<>
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
							<p className="text-sm text-gray-400">
								<span className="font-semibold text-white">
									{items.length}
								</span>{" "}
								file{items.length === 1 ? "" : "s"} in this batch
							</p>
							<button
								type="button"
								onClick={handleReset}
								disabled={anyBusy}
								className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-red-500/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
							>
								<Trash2 className="h-3.5 w-3.5" />
								Clear list
							</button>
						</div>

						<ul className="space-y-3">
							{items.map((item) => (
								<MetadataItemCard
									key={item.id}
									item={item}
									removeAttachments={removeAttachments}
									onRemove={handleRemoveItem}
								/>
							))}
						</ul>

						<button
							type="button"
							onClick={() => fileInputRef.current?.click()}
							disabled={items.length >= MAX_FILES_PER_TOOL}
							className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 px-4 py-3 text-sm text-gray-400 transition-colors hover:border-brand/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
						>
							<Plus className="h-4 w-4" />
							Add more files
						</button>

						{attachmentCount > 0 && readyCount > 0 && (
							<label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
								<input
									type="checkbox"
									checked={removeAttachments}
									onChange={(e) =>
										setRemoveAttachments(e.target.checked)
									}
									disabled={anyBusy}
									className="mt-0.5 h-4 w-4 accent-brand"
								/>
								<span>
									<span className="font-medium text-white">
										Also remove embedded files (
										{attachmentCount})
									</span>
									<span className="mt-0.5 block text-xs text-gray-400">
										Attached files are part of a PDF’s
										content, so they are kept by default.
										Tick this to strip them too.
									</span>
								</span>
							</label>
						)}

						<div className="sticky bottom-4 z-20 mt-6">
							<div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/85 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
								<div className="min-w-0 text-sm">
									<p
										className="font-medium text-white"
										aria-live="polite"
									>
										{statusLine}
									</p>
									<p className="truncate text-xs text-gray-400">
										Output files end in “-clean” • nothing
										leaves this tab
									</p>
								</div>
								<div className="flex flex-col gap-2 sm:flex-row">
									{readyCount > 0 && (
										<button
											type="button"
											onClick={handleClean}
											disabled={anyBusy}
											className="flex items-center justify-center rounded-xl bg-brand px-5 py-3 font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
										>
											{anyBusy ? (
												<>
													<Loader2 className="mr-2 h-5 w-5 animate-spin" />
													Removing metadata…
												</>
											) : (
												<>
													<Eraser className="mr-2 h-5 w-5" />
													Remove metadata from{" "}
													{readyCount} file
													{readyCount === 1 ? "" : "s"}
												</>
											)}
										</button>
									)}
									{doneCount > 0 && (
										<button
											type="button"
											onClick={handleDownloadAll}
											disabled={zipping}
											className={`flex items-center justify-center rounded-xl px-5 py-3 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
												readyCount > 0
													? "border border-white/15 text-white hover:border-brand/60"
													: "bg-brand text-white hover:bg-brand/90"
											}`}
										>
											{zipping ? (
												<Loader2 className="mr-2 h-5 w-5 animate-spin" />
											) : doneCount === 1 ? (
												<Download className="mr-2 h-5 w-5" />
											) : (
												<FileArchive className="mr-2 h-5 w-5" />
											)}
											{zipping
												? "Building zip…"
												: doneCount === 1
													? "Download cleaned file"
													: `Download all ${doneCount} as zip`}
										</button>
									)}
								</div>
							</div>
						</div>
					</>
				)}

				<section className="mt-12 rounded-xl border border-white/10 bg-white/5 p-5">
					<h2 className="text-sm font-semibold text-white">
						What gets removed
					</h2>
					<ul className="mt-3 grid gap-2 text-xs text-gray-400 sm:grid-cols-2">
						<li>
							<span className="text-gray-200">JPEG:</span>{" "}
							EXIF, GPS, XMP, IPTC, comments and C2PA manifests.
							ICC colour profile and image data are untouched.
						</li>
						<li>
							<span className="text-gray-200">PNG:</span> text
							chunks, EXIF, timestamps, C2PA and unknown ancillary
							chunks. Pixel data is untouched.
						</li>
						<li>
							<span className="text-gray-200">WebP:</span> EXIF,
							XMP and C2PA chunks, plus the matching VP8X flags.
							Image data is untouched.
						</li>
						<li>
							<span className="text-gray-200">PDF:</span> title,
							author, subject, keywords, creator, producer,
							dates, custom info, XMP, page and annotation
							metadata, file ID, and optionally embedded files.
						</li>
					</ul>
					<h2 className="mt-5 text-sm font-semibold text-white">
						What it doesn’t cover yet
					</h2>
					<p className="mt-2 text-xs text-gray-400">
						HEIC/HEIF and AVIF photos, Office documents, and
						metadata inside images embedded in a PDF. Cleaning a PDF
						rewrites the file, so existing digital signatures will
						no longer validate.
					</p>
				</section>
			</div>
		</div>
	);
}
