"use client";

import React, { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

import type { RedactionRect } from "@/utils/pdfredactor/redaction";
import {
	acquireRenderSlot,
	releaseRenderSlot,
	THUMBNAIL_CSS_WIDTH,
} from "@/utils/shared/renderQueue";

interface RedactionPageThumbnailProps {
	pdfDoc: PDFDocumentProxy;
	/** 1-based page number, matching pdf.js conventions. */
	pageNumber: number;
	rects: RedactionRect[];
	active: boolean;
	onSelect: (pageNumber: number) => void;
}

export default function RedactionPageThumbnail({
	pdfDoc,
	pageNumber,
	rects,
	active,
	onSelect,
}: RedactionPageThumbnailProps) {
	const cardRef = useRef<HTMLButtonElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [aspect, setAspect] = useState(210 / 297);
	const [renderState, setRenderState] = useState<{
		doc: PDFDocumentProxy;
		page: number;
		status: "rendered" | "failed";
	} | null>(null);
	const rendered =
		renderState?.doc === pdfDoc &&
		renderState.page === pageNumber &&
		renderState.status === "rendered";
	const failed =
		renderState?.doc === pdfDoc &&
		renderState.page === pageNumber &&
		renderState.status === "failed";

	useEffect(() => {
		const canvas = canvasRef.current;
		const card = cardRef.current;
		if (!canvas || !card) return;

		let cancelled = false;
		let started = false;
		let hasSlot = false;
		let renderTask: RenderTask | null = null;

		const render = async () => {
			started = true;
			try {
				await acquireRenderSlot();
				hasSlot = true;
				if (cancelled) return;

				const page = await pdfDoc.getPage(pageNumber);
				if (cancelled) return;

				const baseViewport = page.getViewport({ scale: 1 });
				setAspect(baseViewport.width / baseViewport.height);

				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				const scale = (THUMBNAIL_CSS_WIDTH * dpr) / baseViewport.width;
				const viewport = page.getViewport({ scale });

				canvas.width = Math.max(1, Math.floor(viewport.width));
				canvas.height = Math.max(1, Math.floor(viewport.height));

				renderTask = page.render({
					canvas,
					viewport,
					background: "#ffffff",
				});
				await renderTask.promise;
				if (!cancelled) {
					setRenderState({
						doc: pdfDoc,
						page: pageNumber,
						status: "rendered",
					});
				}
			} catch (err) {
				const name = (err as { name?: string } | null)?.name;
				if (!cancelled && name !== "RenderingCancelledException") {
					setRenderState({
						doc: pdfDoc,
						page: pageNumber,
						status: "failed",
					});
				}
			} finally {
				if (hasSlot) releaseRenderSlot();
			}
		};

		const observer = new IntersectionObserver(
			(entries) => {
				if (
					!started &&
					entries.some((entry) => entry.isIntersecting)
				) {
					observer.disconnect();
					void render();
				}
			},
			{ rootMargin: "400px 0px" }
		);
		observer.observe(card);

		return () => {
			cancelled = true;
			observer.disconnect();
			renderTask?.cancel();
		};
	}, [pdfDoc, pageNumber]);

	const hasRedactions = rects.length > 0;

	return (
		<button
			ref={cardRef}
			type="button"
			data-thumb={pageNumber}
			onClick={() => onSelect(pageNumber)}
			aria-current={active ? "page" : undefined}
			aria-label={`Go to page ${pageNumber}${
				hasRedactions
					? `, ${rects.length} redaction${
							rects.length === 1 ? "" : "s"
						}`
					: ""
			}`}
			className={`group relative rounded-lg border p-1.5 text-left transition-all ${
				active
					? "border-brand bg-brand/10 "
					: "border-white/10 bg-white/5 hover:border-white/25"
			}`}
		>
			<div
				className="relative w-full overflow-hidden rounded bg-white"
				style={{ aspectRatio: aspect }}
			>
				{!rendered && !failed && (
					<div className="absolute inset-0 animate-pulse bg-white/60" />
				)}
				{failed ? (
					<div className="flex h-full w-full flex-col items-center justify-center gap-1 text-neutral-400">
						<FileText className="h-5 w-5" />
						<span className="text-[9px]">No preview</span>
					</div>
				) : (
					<canvas
						ref={canvasRef}
						className={`h-full w-full transition-opacity duration-200 ${
							rendered ? "opacity-100" : "opacity-0"
						}`}
					/>
				)}

				{rects.map((rect) => (
					<span
						key={rect.id}
						className="pointer-events-none absolute bg-black"
						style={{
							left: `${rect.x * 100}%`,
							top: `${rect.y * 100}%`,
							width: `${rect.width * 100}%`,
							height: `${rect.height * 100}%`,
						}}
					/>
				))}

				{hasRedactions && (
					<span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold leading-none text-white shadow">
						{rects.length}
					</span>
				)}
			</div>
			<div className="mt-1 flex items-center justify-between gap-1 px-0.5">
				<span
					className={`truncate text-[11px] font-medium ${
						active ? "text-white" : "text-gray-400"
					}`}
				>
					Page {pageNumber}
				</span>
				{active && (
					<span className="text-[9px] font-semibold uppercase tracking-wide text-gray-200">
						Viewing
					</span>
				)}
			</div>
		</button>
	);
}
