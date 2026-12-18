"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, FileText } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

import {
	acquireRenderSlot,
	releaseRenderSlot,
	THUMBNAIL_CSS_WIDTH,
} from "@/utils/shared/renderQueue";

interface PageThumbnailProps {
	pdfDoc: PDFDocumentProxy;
	/** 1-based page number, matching pdf.js conventions. */
	pageNumber: number;
	selected: boolean;
	onToggle: (pageIndex: number) => void;
}

export default function PageThumbnail({
	pdfDoc,
	pageNumber,
	selected,
	onToggle,
}: PageThumbnailProps) {
	const cardRef = useRef<HTMLButtonElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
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
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				const scale = (THUMBNAIL_CSS_WIDTH * dpr) / baseViewport.width;
				const viewport = page.getViewport({ scale });

				canvas.width = Math.max(1, Math.floor(viewport.width));
				canvas.height = Math.max(1, Math.floor(viewport.height));

				renderTask = page.render({ canvas, viewport });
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
			{ rootMargin: "300px 0px" }
		);
		observer.observe(card);

		return () => {
			cancelled = true;
			observer.disconnect();
			renderTask?.cancel();
		};
	}, [pdfDoc, pageNumber]);

	const canvasOpacity = rendered ? "opacity-100" : "opacity-0";

	return (
		<button
			ref={cardRef}
			type="button"
			onClick={() => onToggle(pageNumber - 1)}
			aria-pressed={selected}
			aria-label={`${selected ? "Cut" : "Keep"} page ${pageNumber}`}
			className={`group relative rounded-xl border p-2 text-left transition-all ${
				selected
					? "border-brand bg-brand/10 "
					: "border-white/10 bg-white/5 hover:border-white/25"
			}`}
		>
			<div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-white">
				{!rendered && !failed && (
					<div className="absolute inset-0 animate-pulse bg-white/60" />
				)}
				{failed ? (
					<div className="flex h-full w-full flex-col items-center justify-center gap-1 text-neutral-400">
						<FileText className="h-6 w-6" />
						<span className="text-[10px]">No preview</span>
					</div>
				) : (
					<canvas
						ref={canvasRef}
						className={`h-full w-full object-contain transition-opacity duration-200 ${canvasOpacity}`}
					/>
				)}
				{rendered && !selected && (
					<div className="absolute inset-0 bg-neutral-950/45" />
				)}
				<span
					className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
						selected
							? "border-brand bg-brand text-white"
							: "border-neutral-400 bg-white/85 text-transparent"
					}`}
				>
					<Check className="h-3 w-3" strokeWidth={3} />
				</span>
			</div>
			<div className="mt-1.5 flex items-center justify-between px-0.5">
				<span
					className={`text-xs font-medium ${
						selected ? "text-white" : "text-gray-400"
					}`}
				>
					Page {pageNumber}
				</span>
				{!selected && (
					<span className="text-[10px] uppercase tracking-wide text-gray-400">
						Cut
					</span>
				)}
			</div>
		</button>
	);
}
