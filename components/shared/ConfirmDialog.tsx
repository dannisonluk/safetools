"use client";

import React, { useEffect, useId, useRef } from "react";

interface ConfirmDialogProps {
	open: boolean;
	title: string;
	description: string;
	confirmLabel?: string;
	cancelLabel?: string;
	destructive?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

/**
 * Accessible dark confirmation dialog replacing native window.confirm().
 */
export default function ConfirmDialog({
	open,
	title,
	description,
	confirmLabel = "Confirm",
	cancelLabel = "Cancel",
	destructive = false,
	onConfirm,
	onCancel,
}: ConfirmDialogProps) {
	const titleId = useId();
	const descriptionId = useId();
	const cancelRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!open) return;
		cancelRef.current?.focus();

		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				onCancel();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [open, onCancel]);

	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
			onClick={onCancel}
		>
			<div
				role="alertdialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={descriptionId}
				className="w-full max-w-md rounded-lg border border-neutral-800 bg-[#0e0e10] p-5"
				onClick={(e) => e.stopPropagation()}
			>
				<h2
					id={titleId}
					className="text-base font-semibold text-white"
				>
					{title}
				</h2>
				<p
					id={descriptionId}
					className="mt-2 text-sm leading-relaxed text-neutral-400"
				>
					{description}
				</p>
				<div className="mt-5 flex items-center justify-end gap-2">
					<button
						ref={cancelRef}
						type="button"
						onClick={onCancel}
						className="rounded-md border border-neutral-700 bg-transparent px-3.5 py-1.5 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white"
					>
						{cancelLabel}
					</button>
					<button
						type="button"
						onClick={onConfirm}
						className={`rounded-md px-3.5 py-1.5 text-sm font-medium text-white transition-colors ${
							destructive
								? "bg-red-600 hover:bg-red-500"
								: "bg-brand hover:bg-brand/90"
						}`}
					>
						{confirmLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
