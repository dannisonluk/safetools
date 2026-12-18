"use client";

import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

import type { RedactionRect } from "@/utils/pdfredactor/redaction";

type Corner = "nw" | "ne" | "sw" | "se";

interface Point {
	x: number;
	y: number;
}

type Interaction =
	| {
			kind: "draw";
			pointerId: number;
			start: Point;
			rect: RedactionRect;
	  }
	| {
			kind: "move";
			pointerId: number;
			start: Point;
			origin: RedactionRect;
			rect: RedactionRect;
	  }
	| {
			kind: "resize";
			pointerId: number;
			handle: Corner;
			start: Point;
			origin: RedactionRect;
			rect: RedactionRect;
	  };

interface RedactionStageProps {
	pdfDoc: PDFDocumentProxy;
	/** 1-based page number. */
	pageNumber: number;
	rects: RedactionRect[];
	selectedId: string | null;
	disabled?: boolean;
	/** When true, dragging pans the zoomed viewer instead of drawing. */
	panMode?: boolean;
	/** Scrollable viewer that hosts this stage (used for mouse panning). */
	scrollRef?: React.RefObject<HTMLDivElement | null>;
	onSelect: (id: string | null) => void;
	onCommit: (nextRects: RedactionRect[]) => void;
}

/** Smallest box (as a fraction of the page) that will be kept. */
const MIN_RECT_SIZE = 0.006;

/** Upper bound for the on-screen canvas so deep zoom stays crisp without
 * exhausting memory on huge pages. */
const MAX_RENDER_WIDTH = 4096;

const CORNERS: Array<{
	corner: Corner;
	left: string;
	top: string;
	cursor: string;
}> = [
	{ corner: "nw", left: "0%", top: "0%", cursor: "nwse-resize" },
	{ corner: "ne", left: "100%", top: "0%", cursor: "nesw-resize" },
	{ corner: "sw", left: "0%", top: "100%", cursor: "nesw-resize" },
	{ corner: "se", left: "100%", top: "100%", cursor: "nwse-resize" },
];

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function computeInteractionRect(
	interaction: Interaction,
	point: Point
): RedactionRect {
	const dx = point.x - interaction.start.x;
	const dy = point.y - interaction.start.y;

	if (interaction.kind === "draw") {
		const x = Math.min(interaction.start.x, point.x);
		const y = Math.min(interaction.start.y, point.y);
		return {
			id: interaction.rect.id,
			x,
			y,
			width: Math.abs(point.x - interaction.start.x),
			height: Math.abs(point.y - interaction.start.y),
		};
	}

	if (interaction.kind === "move") {
		const origin = interaction.origin;
		return {
			id: origin.id,
			x: clamp(origin.x + dx, 0, 1 - origin.width),
			y: clamp(origin.y + dy, 0, 1 - origin.height),
			width: origin.width,
			height: origin.height,
		};
	}

	const origin = interaction.origin;
	let left = origin.x;
	let top = origin.y;
	let right = origin.x + origin.width;
	let bottom = origin.y + origin.height;

	if (interaction.handle === "nw" || interaction.handle === "sw") {
		left = clamp(origin.x + dx, 0, right - MIN_RECT_SIZE);
	}
	if (interaction.handle === "ne" || interaction.handle === "se") {
		right = clamp(origin.x + origin.width + dx, left + MIN_RECT_SIZE, 1);
	}
	if (interaction.handle === "nw" || interaction.handle === "ne") {
		top = clamp(origin.y + dy, 0, bottom - MIN_RECT_SIZE);
	}
	if (interaction.handle === "sw" || interaction.handle === "se") {
		bottom = clamp(origin.y + origin.height + dy, top + MIN_RECT_SIZE, 1);
	}

	return {
		id: origin.id,
		x: left,
		y: top,
		width: right - left,
		height: bottom - top,
	};
}

export default function RedactionStage({
	pdfDoc,
	pageNumber,
	rects,
	selectedId,
	disabled = false,
	panMode = false,
	scrollRef,
	onSelect,
	onCommit,
}: RedactionStageProps) {
	const hostRef = useRef<HTMLDivElement>(null);
	const canvasHostRef = useRef<HTMLDivElement>(null);
	const overlayRef = useRef<HTMLDivElement>(null);
	const panRef = useRef<{
		pointerId: number;
		startX: number;
		startY: number;
		scrollLeft: number;
		scrollTop: number;
	} | null>(null);

	const [width, setWidth] = useState(0);
	const [aspect, setAspect] = useState(210 / 297);
	const [renderResult, setRenderResult] = useState<{
		doc: PDFDocumentProxy;
		page: number;
		width: number;
		status: "ready" | "error";
	} | null>(null);
	const status: "loading" | "ready" | "error" =
		renderResult &&
		renderResult.doc === pdfDoc &&
		renderResult.page === pageNumber &&
		renderResult.width === width
			? renderResult.status
			: "loading";
	const [hasCanvas, setHasCanvas] = useState(false);
	const [interaction, setInteraction] = useState<Interaction | null>(null);
	const [panning, setPanning] = useState(false);

	// Switching tools clears the active pan ref.
	useEffect(() => {
		panRef.current = null;
	}, [panMode]);

	// Track the rendered width of the page so the canvas always matches layout.
	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;

		const measure = () => {
			const nextWidth = host.clientWidth;
			setWidth((prev) => (Math.abs(prev - nextWidth) > 1 ? nextWidth : prev));
		};

		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(host);
		return () => observer.disconnect();
	}, []);

	// Render the current page with pdf.js. A fresh canvas is created for every
	// render so cancelled render tasks can never collide on the same canvas.
	useEffect(() => {
		if (!width) return;

		let cancelled = false;
		let renderTask: RenderTask | null = null;

		const timer = window.setTimeout(() => {
			void (async () => {
				try {
					const page = await pdfDoc.getPage(pageNumber);
					if (cancelled) return;

					const baseViewport = page.getViewport({ scale: 1 });
					setAspect(baseViewport.width / baseViewport.height);

					const dpr = Math.min(window.devicePixelRatio || 1, 2);
					const targetPixelWidth = Math.min(
						Math.max(width * dpr, 1),
						MAX_RENDER_WIDTH
					);
					const scale = targetPixelWidth / baseViewport.width;
					const viewport = page.getViewport({ scale });

					const canvas = document.createElement("canvas");
					canvas.width = Math.max(1, Math.round(viewport.width));
					canvas.height = Math.max(1, Math.round(viewport.height));
					canvas.className = "block h-full w-full";

					renderTask = page.render({
						canvas,
						viewport,
						background: "#ffffff",
					});
					await renderTask.promise;
					if (cancelled) return;

					const canvasHost = canvasHostRef.current;
					if (!canvasHost) return;
					canvasHost.replaceChildren(canvas);
					setHasCanvas(true);
					setRenderResult({
						doc: pdfDoc,
						page: pageNumber,
						width,
						status: "ready",
					});
				} catch (err) {
					const name = (err as { name?: string } | null)?.name;
					if (cancelled || name === "RenderingCancelledException") {
						return;
					}
					console.error("Failed to render PDF page:", err);
					setRenderResult({
						doc: pdfDoc,
						page: pageNumber,
						width,
						status: "error",
					});
				}
			})();
		}, 50);

		return () => {
			cancelled = true;
			window.clearTimeout(timer);
			renderTask?.cancel();
		};
	}, [pdfDoc, pageNumber, width]);

	const getPoint = useCallback((clientX: number, clientY: number): Point => {
		const overlay = overlayRef.current;
		if (!overlay) return { x: 0, y: 0 };
		const bounds = overlay.getBoundingClientRect();
		if (bounds.width === 0 || bounds.height === 0) return { x: 0, y: 0 };
		return {
			x: clamp((clientX - bounds.left) / bounds.width, 0, 1),
			y: clamp((clientY - bounds.top) / bounds.height, 0, 1),
		};
	}, []);

	const capturePointer = useCallback((pointerId: number) => {
		try {
			overlayRef.current?.setPointerCapture(pointerId);
		} catch {
			// Pointer capture can fail if the pointer was already released.
		}
	}, []);

	const handleOverlayPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (disabled) return;

			if (panMode) {
				// Touch panning is handled natively via touch-action; only
				// mouse drags need manual scrolling.
				if (e.pointerType !== "mouse") return;
				if (e.button !== 0 && e.button !== 1) return;
				const scroller = scrollRef?.current;
				if (!scroller) return;

				e.preventDefault();
				capturePointer(e.pointerId);
				panRef.current = {
					pointerId: e.pointerId,
					startX: e.clientX,
					startY: e.clientY,
					scrollLeft: scroller.scrollLeft,
					scrollTop: scroller.scrollTop,
				};
				setPanning(true);
				return;
			}

			if (interaction) return;
			if (e.pointerType === "mouse" && e.button !== 0) return;

			e.preventDefault();
			onSelect(null);
			capturePointer(e.pointerId);

			const point = getPoint(e.clientX, e.clientY);
			const id = `r-${crypto.randomUUID()}`;
			setInteraction({
				kind: "draw",
				pointerId: e.pointerId,
				start: point,
				rect: { id, x: point.x, y: point.y, width: 0, height: 0 },
			});
		},
		[
			capturePointer,
			disabled,
			getPoint,
			interaction,
			onSelect,
			panMode,
			scrollRef,
		]
	);

	const handleBoxPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>, rect: RedactionRect) => {
			if (disabled || interaction || panMode) return;
			if (e.pointerType === "mouse" && e.button !== 0) return;

			e.stopPropagation();
			e.preventDefault();
			onSelect(rect.id);
			capturePointer(e.pointerId);

			const point = getPoint(e.clientX, e.clientY);
			setInteraction({
				kind: "move",
				pointerId: e.pointerId,
				start: point,
				origin: rect,
				rect,
			});
		},
		[capturePointer, disabled, getPoint, interaction, onSelect, panMode]
	);

	const handleHandlePointerDown = useCallback(
		(
			e: React.PointerEvent<HTMLDivElement>,
			rect: RedactionRect,
			handle: Corner
		) => {
			if (disabled || interaction || panMode) return;
			if (e.pointerType === "mouse" && e.button !== 0) return;

			e.stopPropagation();
			e.preventDefault();
			onSelect(rect.id);
			capturePointer(e.pointerId);

			const point = getPoint(e.clientX, e.clientY);
			setInteraction({
				kind: "resize",
				pointerId: e.pointerId,
				handle,
				start: point,
				origin: rect,
				rect,
			});
		},
		[capturePointer, disabled, getPoint, interaction, onSelect, panMode]
	);

	const handleOverlayPointerMove = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (panRef.current && e.pointerId === panRef.current.pointerId) {
				e.preventDefault();
				const scroller = scrollRef?.current;
				if (!scroller) return;
				const pan = panRef.current;
				scroller.scrollTo({
					left: pan.scrollLeft - (e.clientX - pan.startX),
					top: pan.scrollTop - (e.clientY - pan.startY),
				});
				return;
			}

			if (!interaction || e.pointerId !== interaction.pointerId) return;
			e.preventDefault();
			const point = getPoint(e.clientX, e.clientY);
			const nextRect = computeInteractionRect(interaction, point);
			setInteraction((prev) =>
				prev ? { ...prev, rect: nextRect } : prev
			);
		},
		[getPoint, interaction, scrollRef]
	);

	const finishInteraction = useCallback(
		(e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
			if (!interaction || e.pointerId !== interaction.pointerId) return;
			e.preventDefault();

			const point = getPoint(e.clientX, e.clientY);
			const finalRect = computeInteractionRect(interaction, point);
			const current = interaction;

			if (e.currentTarget.hasPointerCapture(e.pointerId)) {
				e.currentTarget.releasePointerCapture(e.pointerId);
			}
			setInteraction(null);

			if (!commit) return;

			if (current.kind === "draw") {
				if (
					finalRect.width < MIN_RECT_SIZE ||
					finalRect.height < MIN_RECT_SIZE
				) {
					return;
				}
				onCommit([...rects, finalRect]);
				onSelect(finalRect.id);
				return;
			}

			const origin = current.origin;
			const changed =
				finalRect.x !== origin.x ||
				finalRect.y !== origin.y ||
				finalRect.width !== origin.width ||
				finalRect.height !== origin.height;
			if (!changed) return;

			onCommit(
				rects.map((rect) =>
					rect.id === finalRect.id ? finalRect : rect
				)
			);
		},
		[getPoint, interaction, onCommit, onSelect, rects]
	);

	const handleOverlayPointerUp = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (panRef.current && e.pointerId === panRef.current.pointerId) {
				if (e.currentTarget.hasPointerCapture(e.pointerId)) {
					e.currentTarget.releasePointerCapture(e.pointerId);
				}
				panRef.current = null;
				setPanning(false);
				return;
			}
			finishInteraction(e, true);
		},
		[finishInteraction]
	);

	const handleOverlayPointerCancel = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (panRef.current && e.pointerId === panRef.current.pointerId) {
				if (e.currentTarget.hasPointerCapture(e.pointerId)) {
					e.currentTarget.releasePointerCapture(e.pointerId);
				}
				panRef.current = null;
				setPanning(false);
				return;
			}
			finishInteraction(e, false);
		},
		[finishInteraction]
	);

	const activeRects = useMemo(() => {
		if (!interaction) return rects;
		if (interaction.kind === "draw") return [...rects, interaction.rect];
		return rects.map((rect) =>
			rect.id === interaction.rect.id ? interaction.rect : rect
		);
	}, [interaction, rects]);

	return (
		<div
			ref={hostRef}
			className="relative mx-auto w-full"
			style={{ aspectRatio: aspect }}
		>
			<div
				ref={canvasHostRef}
				className="absolute inset-0 overflow-hidden rounded-lg bg-white shadow-2xl shadow-black/60 ring-1 ring-white/10"
			/>

			<div
				ref={overlayRef}
				data-testid="redaction-overlay"
				className="absolute inset-0 z-10 rounded-lg"
				style={{
					touchAction: panMode ? "pan-x pan-y" : "none",
					cursor: disabled
						? "default"
						: panMode
							? panning
								? "grabbing"
								: "grab"
							: "crosshair",
				}}
				onPointerDown={handleOverlayPointerDown}
				onPointerMove={handleOverlayPointerMove}
				onPointerUp={handleOverlayPointerUp}
				onPointerCancel={handleOverlayPointerCancel}
			>
				{activeRects.map((rect) => {
					if (rect.width <= 0 || rect.height <= 0) return null;
					const isSelected =
						rect.id === selectedId ||
						(interaction?.kind === "draw" &&
							interaction.rect.id === rect.id);

					return (
						<div
							key={rect.id}
							data-redaction-box={rect.id}
							onPointerDown={(e) =>
								handleBoxPointerDown(e, rect)
							}
							className="absolute select-none bg-black"
							style={{
								left: `${rect.x * 100}%`,
								top: `${rect.y * 100}%`,
								width: `${rect.width * 100}%`,
								height: `${rect.height * 100}%`,
								outline: isSelected
									? "2px solid #0066DF"
									: "1px solid rgba(0, 102, 223, 0.9)",
								outlineOffset: isSelected ? "2px" : "1px",
								cursor: disabled ? "default" : "move",
								touchAction: "none",
								pointerEvents: panMode ? "none" : undefined,
							}}
						>
							{isSelected &&
								!disabled &&
								!panMode &&
								CORNERS.map((handle) => (
									<div
										key={handle.corner}
										data-handle={handle.corner}
										onPointerDown={(e) =>
											handleHandlePointerDown(
												e,
												rect,
												handle.corner
											)
										}
										className="absolute z-20 flex h-6 w-6 items-center justify-center"
										style={{
											left: handle.left,
											top: handle.top,
											transform:
												"translate(-50%, -50%)",
											cursor: handle.cursor,
											touchAction: "none",
										}}
									>
										<span className="block h-3 w-3 rounded-[3px] border-2 border-brand bg-white shadow-md" />
									</div>
								))}
						</div>
					);
				})}
			</div>

			{status === "loading" && !hasCanvas && (
				<div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-lg bg-neutral-100 text-neutral-500">
					<Loader2 className="mb-2 h-7 w-7 animate-spin text-brand" />
					<p className="text-xs font-medium">Rendering page…</p>
				</div>
			)}

			{status === "error" && (
				<div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-lg bg-neutral-900 px-6 text-center text-gray-300">
					<AlertTriangle className="mb-2 h-7 w-7 text-brand" />
					<p className="text-sm font-medium text-white">
						Could not render this page
					</p>
					<p className="mt-1 text-xs text-gray-400">
						Try another page or reload the PDF.
					</p>
				</div>
			)}
		</div>
	);
}
