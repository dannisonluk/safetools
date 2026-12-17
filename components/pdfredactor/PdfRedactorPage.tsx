"use client";

import React, {
	useState,
	useCallback,
	useRef,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	ChangeEvent,
	DragEvent,
} from "react";
import { motion } from "framer-motion";
import {
	CheckCircle2,
	ChevronLeft,
	ChevronRight,
	Download,
	FileLock2,
	Hand,
	Highlighter,
	Layers,
	Loader2,
	MousePointer2,
	Redo2,
	Shield,
	ShieldCheck,
	SquareDashed,
	Trash2,
	Undo2,
	X,
	ZoomIn,
	ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

import {
	DPI_OPTIONS,
	downloadBlob,
	formatFileSize,
	getRedactedFileName,
	isPdfFile,
	redactPdf,
	type RedactionDpi,
	type RedactionRect,
	type RedactionsByPage,
} from "@/utils/pdfredactor/redaction";
import { loadPdfJs } from "@/utils/pdfredactor/pdfjs";
import {
	assertFileSize,
	assertPdfPageCount,
	InputLimitError,
} from "@/utils/shared/limits";
import RedactionStage from "./RedactionStage";
import RedactionPageThumbnail from "./RedactionPageThumbnail";

interface HistoryState {
	past: RedactionsByPage[];
	present: RedactionsByPage;
	future: RedactionsByPage[];
}

type HistoryAction =
	| { type: "reset"; pageCount: number }
	| { type: "commitPage"; pageIndex: number; rects: RedactionRect[] }
	| { type: "clearAll" }
	| { type: "undo" }
	| { type: "redo" };

const EMPTY_HISTORY: HistoryState = { past: [], present: [], future: [] };
const EMPTY_RECTS: RedactionRect[] = [];
const MAX_HISTORY = 50;

function historyReducer(
	state: HistoryState,
	action: HistoryAction
): HistoryState {
	switch (action.type) {
		case "reset":
			return {
				past: [],
				present: Array.from(
					{ length: Math.max(0, action.pageCount) },
					() => []
				),
				future: [],
			};
		case "commitPage": {
			if (
				action.pageIndex < 0 ||
				action.pageIndex >= state.present.length
			) {
				return state;
			}
			if (state.present[action.pageIndex] === action.rects) return state;
			const next = state.present.map((rects, index) =>
				index === action.pageIndex ? action.rects : rects
			);
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: next,
				future: [],
			};
		}
		case "clearAll": {
			if (!state.present.some((page) => page.length > 0)) return state;
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: state.present.map(() => []),
				future: [],
			};
		}
		case "undo": {
			if (state.past.length === 0) return state;
			const previous = state.past[state.past.length - 1];
			return {
				past: state.past.slice(0, -1),
				present: previous,
				future: [state.present, ...state.future],
			};
		}
		case "redo": {
			if (state.future.length === 0) return state;
			const [next, ...rest] = state.future;
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: next,
				future: rest,
			};
		}
		default:
			return state;
	}
}

const DPI_HINTS: Record<RedactionDpi, string> = {
	150: "Smallest file. Fine for on-screen reading; small print may look soft.",
	200: "Recommended balance of crisp text and reasonable file size.",
	300: "Sharpest print quality. Output files are much larger.",
};

const ICON_BUTTON_CLASS =
	"flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/30 text-gray-300 transition-colors hover:border-brand/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-30";

/** 1 = fit width; larger values magnify the page inside a scrollable viewer. */
const ZOOM_LEVELS = [0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4] as const;
const MIN_ZOOM = ZOOM_LEVELS[0];
const MAX_ZOOM = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];

export default function PdfRedactorPage() {
	const [file, setFile] = useState<File | null>(null);
	const [docId, setDocId] = useState(0);
	const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
	const [pageCount, setPageCount] = useState(0);
	const [currentPage, setCurrentPage] = useState(1);
	const [history, dispatch] = useReducer(historyReducer, EMPTY_HISTORY);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [zoom, setZoom] = useState(1);
	const [panMode, setPanMode] = useState(false);
	const [dpi, setDpi] = useState<RedactionDpi>(200);
	const [loading, setLoading] = useState(false);
	const [exporting, setExporting] = useState(false);
	const [progress, setProgress] = useState<{
		done: number;
		total: number;
	} | null>(null);
	const [dragActive, setDragActive] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [exportError, setExportError] = useState<string | null>(null);
	const [exportResult, setExportResult] = useState<{
		filename: string;
		size: number;
	} | null>(null);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const viewerRef = useRef<HTMLElement>(null);
	const zoomScrollRef = useRef<HTMLDivElement>(null);
	const pendingZoomCenterRef = useRef<{ x: number; y: number } | null>(null);
	const pageListRef = useRef<HTMLDivElement>(null);
	const loadTokenRef = useRef(0);
	const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
	const totalRedactionsRef = useRef(0);

	const totalRedactions = useMemo(
		() =>
			history.present.reduce(
				(sum, page) => sum + page.length,
				0
			),
		[history.present]
	);
	const affectedPages = useMemo(
		() => history.present.filter((page) => page.length > 0).length,
		[history.present]
	);
	const currentRects = useMemo(
		() => history.present[currentPage - 1] ?? EMPTY_RECTS,
		[history.present, currentPage]
	);
	const selectedRect = selectedId
		? currentRects.find((rect) => rect.id === selectedId) ?? null
		: null;
	const canUndo = history.past.length > 0;
	const canRedo = history.future.length > 0;
	const outputName = file ? getRedactedFileName(file.name) : "";
	const progressPercent =
		progress && progress.total > 0
			? Math.round((progress.done / progress.total) * 100)
			: 0;
	const zoomIndex = Math.max(
		0,
		ZOOM_LEVELS.findIndex((level) => level === zoom)
	);
	const canZoomOut = zoom > MIN_ZOOM;
	const canZoomIn = zoom < MAX_ZOOM;

	const changeZoom = useCallback(
		(nextZoom: number) => {
			if (nextZoom === zoom) return;

			if (zoom > 1) {
				// Keep the same spot centered while zooming further in/out.
				const scroller = zoomScrollRef.current;
				if (scroller) {
					pendingZoomCenterRef.current = {
						x:
							(scroller.scrollLeft +
								scroller.clientWidth / 2) /
							Math.max(scroller.scrollWidth, 1),
						y:
							(scroller.scrollTop +
								scroller.clientHeight / 2) /
							Math.max(scroller.scrollHeight, 1),
					};
				}
			} else {
				// Coming from fit width, start at the top-left of the page.
				pendingZoomCenterRef.current = { x: 0, y: 0 };
			}

			setZoom(nextZoom);
			if (nextZoom <= 1) setPanMode(false);
		},
		[zoom]
	);

	const stepZoom = useCallback(
		(direction: number) => {
			const nextIndex = Math.min(
				ZOOM_LEVELS.length - 1,
				Math.max(0, zoomIndex + direction)
			);
			changeZoom(ZOOM_LEVELS[nextIndex]);
		},
		[changeZoom, zoomIndex]
	);

	const togglePanMode = useCallback(() => {
		if (zoom <= 1) return;
		setPanMode((prev) => !prev);
		setSelectedId(null);
	}, [zoom]);

	// Restore the scroll position around the previous center after zooming.
	useLayoutEffect(() => {
		const scroller = zoomScrollRef.current;
		const center = pendingZoomCenterRef.current;
		if (!scroller || !center) return;
		pendingZoomCenterRef.current = null;
		scroller.scrollLeft = Math.max(
			0,
			center.x * scroller.scrollWidth - scroller.clientWidth / 2
		);
		scroller.scrollTop = Math.max(
			0,
			center.y * scroller.scrollHeight - scroller.clientHeight / 2
		);
	}, [zoom]);

	useEffect(() => {
		totalRedactionsRef.current = totalRedactions;
	}, [totalRedactions]);

	// Destroy the active pdf.js document when the page unmounts.
	useEffect(() => {
		return () => {
			loadTokenRef.current += 1;
			const doc = pdfDocRef.current;
			pdfDocRef.current = null;
			if (doc) void doc.destroy();
		};
	}, []);

	// Keep the active thumbnail visible inside the pages list.
	useEffect(() => {
		const list = pageListRef.current;
		if (!list) return;
		const thumb = list.querySelector<HTMLElement>(
			`[data-thumb="${currentPage}"]`
		);
		if (!thumb) return;
		const top = thumb.offsetTop;
		const bottom = top + thumb.offsetHeight;
		if (top < list.scrollTop) {
			list.scrollTop = Math.max(0, top - 8);
		} else if (bottom > list.scrollTop + list.clientHeight) {
			list.scrollTop = bottom - list.clientHeight + 8;
		}
	}, [currentPage, pageCount, pdfDoc]);

	const loadFile = useCallback(async (candidate: File) => {
		if (!isPdfFile(candidate)) {
			setError("That file is not a PDF. Please choose a .pdf file.");
			return;
		}

		const token = ++loadTokenRef.current;
		setError(null);
		setExportError(null);
		setExportResult(null);
		setProgress(null);
		setDragActive(false);

		const previous = pdfDocRef.current;
		pdfDocRef.current = null;
		setPdfDoc(null);
		setFile(null);
		setPageCount(0);
		setCurrentPage(1);
		setSelectedId(null);
		setZoom(1);
		setPanMode(false);
		pendingZoomCenterRef.current = null;
		dispatch({ type: "reset", pageCount: 0 });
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
			if (count < 1) {
				void doc.destroy();
				throw new Error("EMPTY_PDF");
			}
			try {
				assertPdfPageCount(count, candidate.name);
			} catch (err) {
				void doc.destroy();
				throw err;
			}

			pdfDocRef.current = doc;
			setPdfDoc(doc);
			setFile(candidate);
			setPageCount(count);
			setCurrentPage(1);
			setDocId((prev) => prev + 1);
			dispatch({ type: "reset", pageCount: count });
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
			} else if ((err as Error | null)?.message === "EMPTY_PDF") {
				setError("This PDF has no pages to redact.");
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

	const requestLoad = useCallback(
		(candidate: File) => {
			if (exporting) return;
			if (!isPdfFile(candidate)) {
				setError(
					"That file is not a PDF. Please choose a .pdf file."
				);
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
			if (
				pdfDocRef.current &&
				totalRedactionsRef.current > 0 &&
				!window.confirm(
					"Loading a new PDF will discard the redactions on the current document. Continue?"
				)
			) {
				return;
			}
			void loadFile(candidate);
		},
		[exporting, loadFile]
	);

	const handleReset = useCallback(() => {
		if (exporting) return;
		if (
			totalRedactionsRef.current > 0 &&
			!window.confirm("Remove this PDF and discard its redactions?")
		) {
			return;
		}
		loadTokenRef.current += 1;
		const doc = pdfDocRef.current;
		pdfDocRef.current = null;
		setPdfDoc(null);
		setFile(null);
		setPageCount(0);
		setCurrentPage(1);
		setSelectedId(null);
		setZoom(1);
		setPanMode(false);
		pendingZoomCenterRef.current = null;
		setLoading(false);
		setError(null);
		setExportError(null);
		setExportResult(null);
		setProgress(null);
		dispatch({ type: "reset", pageCount: 0 });
		if (doc) void doc.destroy();
	}, [exporting]);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const picked = e.target.files?.[0];
			e.target.value = "";
			if (picked) requestLoad(picked);
		},
		[requestLoad]
	);

	const handleDragEnter = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			if (!e.dataTransfer?.types?.includes("Files")) return;
			e.preventDefault();
			e.stopPropagation();
			if (!exporting) setDragActive(true);
		},
		[exporting]
	);

	const handleDragOver = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			if (!e.dataTransfer?.types?.includes("Files")) return;
			e.preventDefault();
			if (!exporting) setDragActive(true);
		},
		[exporting]
	);

	const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
		setDragActive(false);
	}, []);

	const handleDrop = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			e.preventDefault();
			e.stopPropagation();
			setDragActive(false);
			const dropped = e.dataTransfer.files?.[0];
			if (dropped) requestLoad(dropped);
		},
		[requestLoad]
	);

	const goToPage = useCallback(
		(page: number) => {
			const next = Math.min(Math.max(page, 1), Math.max(pageCount, 1));
			setCurrentPage((prev) => (prev === next ? prev : next));
			setSelectedId(null);
			setPanMode(false);
			pendingZoomCenterRef.current = null;
			const scroller = zoomScrollRef.current;
			if (scroller) {
				scroller.scrollLeft = 0;
				scroller.scrollTop = 0;
			}
		},
		[pageCount]
	);

	const handleThumbnailSelect = useCallback(
		(page: number) => {
			if (exporting) return;
			goToPage(page);
			if (
				typeof window !== "undefined" &&
				window.matchMedia("(max-width: 1023px)").matches
			) {
				requestAnimationFrame(() => {
					viewerRef.current?.scrollIntoView({
						behavior: "smooth",
						block: "start",
					});
				});
			}
		},
		[exporting, goToPage]
	);

	const commitCurrentPage = useCallback(
		(nextRects: RedactionRect[]) => {
			dispatch({
				type: "commitPage",
				pageIndex: currentPage - 1,
				rects: nextRects,
			});
			setExportResult(null);
			setExportError(null);
		},
		[currentPage]
	);

	const handleDeleteSelected = useCallback(() => {
		if (!selectedId || exporting) return;
		const next = currentRects.filter((rect) => rect.id !== selectedId);
		if (next.length === currentRects.length) {
			setSelectedId(null);
			return;
		}
		dispatch({
			type: "commitPage",
			pageIndex: currentPage - 1,
			rects: next,
		});
		setSelectedId(null);
		setExportResult(null);
		setExportError(null);
	}, [selectedId, exporting, currentRects, currentPage]);

	const handleClearPage = useCallback(() => {
		if (exporting || currentRects.length === 0) return;
		dispatch({
			type: "commitPage",
			pageIndex: currentPage - 1,
			rects: [],
		});
		setSelectedId(null);
		setExportResult(null);
		setExportError(null);
	}, [exporting, currentRects.length, currentPage]);

	const handleClearAll = useCallback(() => {
		if (exporting || totalRedactions === 0) return;
		dispatch({ type: "clearAll" });
		setSelectedId(null);
		setExportResult(null);
		setExportError(null);
	}, [exporting, totalRedactions]);

	const handleUndo = useCallback(() => {
		if (exporting || !canUndo) return;
		dispatch({ type: "undo" });
		setSelectedId(null);
		setExportResult(null);
		setExportError(null);
	}, [exporting, canUndo]);

	const handleRedo = useCallback(() => {
		if (exporting || !canRedo) return;
		dispatch({ type: "redo" });
		setSelectedId(null);
		setExportResult(null);
		setExportError(null);
	}, [exporting, canRedo]);

	// Keyboard shortcuts: undo/redo, delete selected box, zoom/pan, page nav.
	useEffect(() => {
		if (!pdfDoc) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement | null;
			if (target) {
				const tag = target.tagName;
				if (
					tag === "INPUT" ||
					tag === "TEXTAREA" ||
					tag === "SELECT" ||
					target.isContentEditable
				) {
					return;
				}
			}

			const mod = e.ctrlKey || e.metaKey;
			if (mod) {
				const key = e.key.toLowerCase();
				if (key === "z") {
					if (exporting) return;
					e.preventDefault();
					if (e.shiftKey) handleRedo();
					else handleUndo();
					return;
				}
				if (key === "y") {
					if (exporting) return;
					e.preventDefault();
					handleRedo();
					return;
				}
				return;
			}

			if (exporting || loading) return;

			if (e.key === "+" || e.key === "=") {
				e.preventDefault();
				stepZoom(1);
				return;
			}
			if (e.key === "-" || e.key === "_") {
				e.preventDefault();
				stepZoom(-1);
				return;
			}
			if (e.key === "0") {
				e.preventDefault();
				changeZoom(1);
				return;
			}
			if (e.key.toLowerCase() === "p") {
				if (zoom > 1) togglePanMode();
				return;
			}
			if (e.key === "Delete" || e.key === "Backspace") {
				if (selectedId) {
					e.preventDefault();
					handleDeleteSelected();
				}
				return;
			}
			if (e.key === "Escape") {
				if (panMode) setPanMode(false);
				else setSelectedId(null);
				return;
			}
			if (e.key === "ArrowLeft" || e.key === "PageUp") {
				e.preventDefault();
				goToPage(currentPage - 1);
				return;
			}
			if (e.key === "ArrowRight" || e.key === "PageDown") {
				e.preventDefault();
				goToPage(currentPage + 1);
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		pdfDoc,
		exporting,
		loading,
		selectedId,
		zoom,
		panMode,
		stepZoom,
		changeZoom,
		togglePanMode,
		handleDeleteSelected,
		handleUndo,
		handleRedo,
		goToPage,
		currentPage,
	]);

	const handleExport = useCallback(async () => {
		if (!file || totalRedactions === 0 || exporting) return;
		setExporting(true);
		setError(null);
		setExportError(null);
		setExportResult(null);
		setProgress({ done: 0, total: pageCount });
		setSelectedId(null);

		try {
			const result = await redactPdf(file, history.present, {
				dpi,
				onProgress: (done, total) => setProgress({ done, total }),
			});
			const filename = getRedactedFileName(file.name);
			downloadBlob(result.blob, filename);
			setExportResult({ filename, size: result.blob.size });
		} catch (err) {
			console.error("Failed to redact PDF:", err);
			const name = (err as { name?: string } | null)?.name;
			if (name === "PasswordException") {
				setExportError(
					"This PDF is password-protected. Remove the password and try again."
				);
			} else if (err instanceof InputLimitError) {
				setExportError(err.message);
			} else {
				setExportError(
					"Could not create the redacted PDF. Please try again."
				);
			}
		} finally {
			setExporting(false);
			setProgress(null);
		}
	}, [file, totalRedactions, exporting, pageCount, history.present, dpi]);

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
						<FileLock2 className="mx-auto mb-2 h-8 w-8 text-brand" />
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

			<div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				{/* Header */}
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="mb-8"
				>
					<h1 className="mb-2 text-4xl font-bold text-white">
						PDF Redactor
					</h1>
					<p className="max-w-2xl text-gray-400">
						Black out confidential details before sharing. Draw
						black boxes over anything sensitive and download a
						clean, flattened PDF.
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

				{/* Load error banner */}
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
					<motion.div
						initial={{ opacity: 0, y: 10 }}
						animate={{ opacity: 1, y: 0 }}
					>
						<div
							className={`flex min-h-[280px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-all ${
								dragActive
									? "border-brand bg-brand/10"
									: "border-white/20 hover:border-brand/50"
							}`}
						>
							{loading ? (
								<>
									<Loader2 className="mb-4 h-12 w-12 animate-spin text-brand" />
									<p className="text-white">
										Reading PDF…
									</p>
									<p className="mt-1 text-sm text-gray-400">
										Pages are loaded right in your
										browser
									</p>
								</>
							) : (
								<>
									<div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand/20 bg-brand/10">
										<FileLock2 className="h-7 w-7 text-brand" />
									</div>
									<p className="mb-1 text-lg font-medium text-white">
										Drop a PDF here to start redacting
									</p>
									<p className="mb-5 text-sm text-gray-400">
										or choose a file from your device
									</p>
									<button
										type="button"
										onClick={() =>
											fileInputRef.current?.click()
										}
										className="rounded-lg bg-brand px-6 py-2.5 font-medium text-white transition-colors hover:bg-brand/90"
									>
										Browse Files
									</button>
									<p className="mt-4 text-xs text-gray-400">
										Single PDF • Processed locally •
										Nothing is uploaded
									</p>
								</>
							)}
						</div>

						<div className="mt-8 grid gap-4 md:grid-cols-3">
							<div className="rounded-2xl border border-white/10 bg-white/5 p-5">
								<div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-brand/15 text-brand">
									<SquareDashed className="h-5 w-5" />
								</div>
								<h2 className="mb-1.5 text-base font-semibold text-white">
									Draw to black out
								</h2>
								<p className="text-sm leading-relaxed text-gray-400">
									Drag over names, numbers, or clauses.
									Move and resize boxes until coverage is
									exact.
								</p>
							</div>
							<div className="rounded-2xl border border-white/10 bg-white/5 p-5">
								<div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-brand/15 text-brand">
									<Layers className="h-5 w-5" />
								</div>
								<h2 className="mb-1.5 text-base font-semibold text-white">
									Flattened, not covered
								</h2>
								<p className="text-sm leading-relaxed text-gray-400">
									Marks are burned into page images in a
									brand-new PDF, so nothing underneath can
									be copied or uncovered.
								</p>
							</div>
							<div className="rounded-2xl border border-white/10 bg-white/5 p-5">
								<div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-brand/15 text-brand">
									<Shield className="h-5 w-5" />
								</div>
								<h2 className="mb-1.5 text-base font-semibold text-white">
									Stays on your device
								</h2>
								<p className="text-sm leading-relaxed text-gray-400">
									The PDF is read and rewritten entirely in
									your browser. No uploads, no accounts, no
									tracking.
								</p>
							</div>
						</div>
					</motion.div>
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
								<Highlighter className="h-5 w-5 text-white" />
							</div>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-white">
									{file.name}
								</p>
								<p className="text-xs text-gray-400">
									{formatFileSize(file.size)} • {pageCount}{" "}
									page{pageCount === 1 ? "" : "s"}
									{totalRedactions > 0
										? ` • ${totalRedactions} box${
												totalRedactions === 1
													? ""
													: "es"
											}`
										: ""}
								</p>
							</div>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() =>
										fileInputRef.current?.click()
									}
									disabled={exporting}
									className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
								>
									Change PDF
								</button>
								<button
									type="button"
									onClick={handleReset}
									disabled={exporting}
									aria-label="Remove PDF"
									title="Remove PDF"
									className="rounded-lg border border-white/15 p-1.5 text-gray-400 transition-colors hover:border-red-500/50 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<X className="h-4 w-4" />
								</button>
							</div>
						</motion.div>

						<div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
							{/* Viewer */}
							<section
								ref={viewerRef}
								className="min-w-0 scroll-mt-20"
							>
								<div className="rounded-xl border border-white/10 bg-white/5 p-3 sm:p-4">
									{/* Toolbar */}
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
											<button
												type="button"
												onClick={() =>
													goToPage(
														currentPage - 1
													)
												}
												disabled={
													currentPage <= 1 ||
													exporting
												}
												aria-label="Previous page"
												title="Previous page (←)"
												className={ICON_BUTTON_CLASS}
											>
												<ChevronLeft className="h-4 w-4" />
											</button>
											<span className="min-w-[64px] text-center text-sm text-gray-400 sm:min-w-[92px]">
												<span className="hidden sm:inline">
													Page{" "}
												</span>
												<span className="font-semibold text-white">
													{currentPage}
												</span>{" "}
												/ {pageCount}
											</span>
											<button
												type="button"
												onClick={() =>
													goToPage(
														currentPage + 1
													)
												}
												disabled={
													currentPage >= pageCount ||
													exporting
												}
												aria-label="Next page"
												title="Next page (→)"
												className={ICON_BUTTON_CLASS}
											>
												<ChevronRight className="h-4 w-4" />
											</button>

											<div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />

											<button
												type="button"
												onClick={() => stepZoom(-1)}
												disabled={
													!canZoomOut || exporting
												}
												aria-label="Zoom out"
												title="Zoom out (-)"
												className={ICON_BUTTON_CLASS}
											>
												<ZoomOut className="h-4 w-4" />
											</button>
											<button
												type="button"
												onClick={() => changeZoom(1)}
												disabled={exporting}
												aria-label="Reset zoom to fit width"
												title="Reset to fit width (0)"
												className="h-9 min-w-[46px] rounded-lg border border-white/10 bg-black/30 px-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-brand/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[54px] sm:px-2"
											>
												{Math.round(zoom * 100)}%
											</button>
											<button
												type="button"
												onClick={() => stepZoom(1)}
												disabled={
													!canZoomIn || exporting
												}
												aria-label="Zoom in"
												title="Zoom in (+)"
												className={ICON_BUTTON_CLASS}
											>
												<ZoomIn className="h-4 w-4" />
											</button>

											{zoom > 1 && (
												<button
													type="button"
													onClick={togglePanMode}
													disabled={exporting}
													aria-label={
														panMode
															? "Switch to draw tool"
															: "Pan tool"
													}
													aria-pressed={panMode}
													title={
														panMode
															? "Draw tool (P)"
															: "Pan tool (P)"
													}
													className={`${ICON_BUTTON_CLASS} ${
														panMode
															? "border-brand/60 bg-brand/15 text-gray-200"
															: ""
													}`}
												>
													{panMode ? (
														<Highlighter className="h-4 w-4" />
													) : (
														<Hand className="h-4 w-4" />
													)}
												</button>
											)}
										</div>

										<div className="ml-auto flex items-center gap-1.5">
											<button
												type="button"
												onClick={handleUndo}
												disabled={
													!canUndo || exporting
												}
												aria-label="Undo"
												title="Undo (Ctrl+Z)"
												className={ICON_BUTTON_CLASS}
											>
												<Undo2 className="h-4 w-4" />
											</button>
											<button
												type="button"
												onClick={handleRedo}
												disabled={
													!canRedo || exporting
												}
												aria-label="Redo"
												title="Redo (Ctrl+Shift+Z)"
												className={ICON_BUTTON_CLASS}
											>
												<Redo2 className="h-4 w-4" />
											</button>
											<div className="mx-1 h-5 w-px bg-white/10" />
											<button
												type="button"
												onClick={handleClearPage}
												disabled={
													currentRects.length ===
														0 || exporting
												}
												title="Clear boxes on this page"
												className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 text-xs font-medium text-gray-300 transition-colors hover:border-red-500/40 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
											>
												<Trash2 className="h-3.5 w-3.5" />
												<span className="hidden sm:inline">
													Clear page
												</span>
											</button>
										</div>
									</div>

									{/* Page canvas + redaction overlay */}
									<div className="relative mt-3">
										<div
											ref={zoomScrollRef}
											data-testid="page-scroller"
											className={`rounded-lg border border-white/5 bg-neutral-950/80 p-3 sm:p-5 ${
												zoom > 1
													? "max-h-[calc(100vh-220px)] overflow-auto overscroll-contain"
													: "overflow-x-auto"
											}`}
										>
											<div
												className={
													zoom > 1
														? ""
														: "mx-auto"
												}
												style={{
													width: `${zoom * 100}%`,
													maxWidth:
														zoom <= 1
															? "820px"
															: undefined,
												}}
											>
												<RedactionStage
													key={`${docId}-${currentPage}`}
													pdfDoc={pdfDoc}
													pageNumber={currentPage}
													rects={currentRects}
													selectedId={selectedId}
													disabled={exporting}
													panMode={panMode}
													scrollRef={zoomScrollRef}
													onSelect={setSelectedId}
													onCommit={commitCurrentPage}
												/>
											</div>
										</div>

										{exporting && (
											<div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-lg bg-black/55 px-4 backdrop-blur-[2px]">
												<div className="rounded-xl border border-white/15 bg-black/85 px-5 py-4 text-center shadow-2xl">
													<Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-brand" />
													<p className="text-sm font-medium text-white">
														{progress &&
														progress.done >=
															progress.total
															? "Finalizing PDF…"
															: `Flattening page ${
																	progress
																		? Math.min(
																				progress.done +
																					1,
																				progress.total
																			)
																		: 1
																} of ${
																	progress?.total ??
																	pageCount
																}…`}
													</p>
													<p className="mt-1 text-xs text-gray-400">
														Burning black boxes
														into the page image
													</p>
												</div>
											</div>
										)}
									</div>

									<div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-gray-400">
										{panMode ? (
											<span className="inline-flex items-center gap-1.5">
												<Hand className="h-3.5 w-3.5 shrink-0" />
												Pan mode: drag to move around
												the zoomed page. Press P to
												switch back to drawing.
											</span>
										) : (
											<span className="inline-flex items-center gap-1.5">
												<MousePointer2 className="h-3.5 w-3.5 shrink-0" />
												{zoom > 1
													? "Drag to draw a black box. Use the pan tool to move around the zoomed page."
													: "Drag on the page to draw a black box. Click a box to move it; drag a corner to resize."}
											</span>
										)}
										<span className="hidden sm:inline">
											+/− zoom • 0 fit width •
											Delete removes selected •
											Ctrl/⌘+Z undo
										</span>
									</div>
								</div>
							</section>

							{/* Sidebar */}
							<aside className="space-y-4">
								{/* Export panel */}
								<div className="rounded-xl border border-white/10 bg-white/5 p-4">
									<div className="flex items-center justify-between gap-2">
										<h2 className="text-sm font-semibold text-white">
											Redact &amp; Export
										</h2>
										{totalRedactions > 0 && (
											<button
												type="button"
												onClick={handleClearAll}
												disabled={exporting}
												className="text-xs text-gray-400 transition-colors hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
											>
												Clear all
											</button>
										)}
									</div>

									<div className="mt-3 grid grid-cols-2 gap-2">
										<div className="rounded-lg border border-white/10 bg-black/30 p-3">
											<p className="text-2xl font-bold leading-none text-white">
												{totalRedactions}
											</p>
											<p className="mt-1.5 text-[11px] text-gray-400">
												black box
												{totalRedactions === 1
													? ""
													: "es"}
											</p>
										</div>
										<div className="rounded-lg border border-white/10 bg-black/30 p-3">
											<p className="text-2xl font-bold leading-none text-white">
												{affectedPages}
												<span className="text-sm font-normal text-gray-400">
													{" "}
													/ {pageCount}
												</span>
											</p>
											<p className="mt-1.5 text-[11px] text-gray-400">
												page
												{affectedPages === 1
													? ""
													: "s"}{" "}
												affected
											</p>
										</div>
									</div>

									{selectedRect && (
										<div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2">
											<p className="text-xs leading-snug text-gray-200">
												Box selected — drag to move,
												corner handles resize.
											</p>
											<button
												type="button"
												onClick={handleDeleteSelected}
												disabled={exporting}
												aria-label="Delete selected box"
												title="Delete selected box (Delete)"
												className="shrink-0 rounded-md border border-brand/30 p-1.5 text-gray-200 transition-colors hover:bg-brand/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
											>
												<Trash2 className="h-3.5 w-3.5" />
											</button>
										</div>
									)}

									<div className="mt-4">
										<div className="flex items-center justify-between">
											<span className="text-sm font-medium text-white">
												Output quality
											</span>
											<span className="text-xs text-gray-400">
												{dpi} DPI
											</span>
										</div>
										<div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-black/50 p-1">
											{DPI_OPTIONS.map((option) => (
												<button
													key={option}
													type="button"
													disabled={exporting}
													onClick={() => {
														setDpi(option);
														setExportResult(null);
														setExportError(null);
													}}
													className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
														dpi === option
															? "bg-brand text-white shadow"
															: "text-gray-400 hover:text-white"
													}`}
												>
													{option} DPI
												</button>
											))}
										</div>
										<p className="mt-2 text-[11px] leading-relaxed text-gray-400">
											{DPI_HINTS[dpi]}
										</p>
									</div>

									{exportError && (
										<div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-300">
											{exportError}
										</div>
									)}

									{exportResult && !exporting && (
										<div className="mt-4 flex items-start gap-2 rounded-lg border border-brand/30 bg-brand/10 p-3 text-xs text-gray-200">
											<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
											<div className="min-w-0">
												<p className="font-medium text-gray-200">
													Redacted PDF downloaded
												</p>
												<p className="mt-0.5 break-all text-gray-200">
													{exportResult.filename} •{" "}
													{formatFileSize(
														exportResult.size
													)}
												</p>
											</div>
										</div>
									)}

									{exporting && (
										<div className="mt-4">
											<div className="h-1.5 overflow-hidden rounded-full bg-white/10">
												<div
													className="h-full rounded-full bg-brand transition-[width] duration-200"
													style={{
														width: `${progressPercent}%`,
													}}
												/>
											</div>
											<p className="mt-1.5 text-[11px] text-gray-400">
												Flattening pages locally —
												keep this tab open.
											</p>
										</div>
									)}

									<button
										type="button"
										onClick={handleExport}
										disabled={
											totalRedactions === 0 || exporting
										}
										className="mt-4 flex w-full items-center justify-center rounded-xl bg-brand px-5 py-3 font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-45"
									>
										{exporting ? (
											<>
												<Loader2 className="mr-2 h-5 w-5 animate-spin" />
												Creating PDF…
											</>
										) : (
											<>
												<Download className="mr-2 h-5 w-5" />
												Redact &amp; Download
											</>
										)}
									</button>
									<p className="mt-2 truncate text-center text-[11px] text-gray-400">
										{totalRedactions === 0
											? "Draw at least one black box to enable export."
											: `Output: ${outputName}`}
									</p>

									<div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-3">
										<div className="flex items-start gap-2">
											<ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
											<div>
												<p className="text-xs font-medium text-white">
													True, permanent redaction
												</p>
												<p className="mt-1 text-[11px] leading-relaxed text-gray-400">
													Every page is rebuilt as a
													flattened image with the
													black boxes burned in.
													Hidden text, layers, links,
													and original metadata are
													left out. Output text is
													not selectable.
												</p>
											</div>
										</div>
									</div>
								</div>

								{/* Pages panel */}
								<div className="rounded-xl border border-white/10 bg-white/5 p-4">
									<div className="mb-3 flex items-center justify-between">
										<h2 className="text-sm font-semibold text-white">
											Pages
										</h2>
										<span className="text-xs text-gray-400">
											{pageCount} page
											{pageCount === 1 ? "" : "s"}
										</span>
									</div>
									<div
										ref={pageListRef}
										className="relative grid max-h-[380px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-2"
									>
										{Array.from(
											{ length: pageCount },
											(_, index) => (
												<RedactionPageThumbnail
													key={index + 1}
													pdfDoc={pdfDoc}
													pageNumber={index + 1}
													rects={
														history.present[
															index
														] ?? []
													}
													active={
														currentPage ===
														index + 1
													}
													onSelect={
														handleThumbnailSelect
													}
												/>
											)
										)}
									</div>
								</div>
							</aside>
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
