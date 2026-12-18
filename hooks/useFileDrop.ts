"use client";

import { useCallback, useState, type DragEvent } from "react";

interface UseFileDropOptions {
	onFiles: (files: File[]) => void;
	disabled?: boolean;
}

/**
 * Shared drag-and-drop file state and event handlers.
 * Ignores non-file drags and child-element dragleave transitions.
 */
export function useFileDrop({ onFiles, disabled = false }: UseFileDropOptions) {
	const [dragActive, setDragActive] = useState(false);

	const onDragEnter = useCallback(
		(e: DragEvent<HTMLElement>) => {
			if (disabled || !e.dataTransfer?.types?.includes("Files")) return;
			e.preventDefault();
			e.stopPropagation();
			setDragActive(true);
		},
		[disabled]
	);

	const onDragOver = useCallback(
		(e: DragEvent<HTMLElement>) => {
			if (disabled || !e.dataTransfer?.types?.includes("Files")) return;
			e.preventDefault();
			e.stopPropagation();
			setDragActive(true);
		},
		[disabled]
	);

	const onDragLeave = useCallback((e: DragEvent<HTMLElement>) => {
		e.preventDefault();
		e.stopPropagation();
		if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
		setDragActive(false);
	}, []);

	const onDrop = useCallback(
		(e: DragEvent<HTMLElement>) => {
			e.preventDefault();
			e.stopPropagation();
			setDragActive(false);
			if (disabled) return;
			const dropped = Array.from(e.dataTransfer.files ?? []);
			if (dropped.length > 0) {
				onFiles(dropped);
			}
		},
		[disabled, onFiles]
	);

	return {
		dragActive,
		setDragActive,
		dropHandlers: {
			onDragEnter,
			onDragOver,
			onDragLeave,
			onDrop,
		},
	};
}
