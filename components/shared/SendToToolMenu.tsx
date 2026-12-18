"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { TOOLS } from "@/config/tools";
import {
	useFileHandoff,
	type HandoffToolId,
} from "./FileHandoffProvider";

interface SendToToolMenuProps {
	targets: ReadonlyArray<HandoffToolId>;
	getFile: () => File | null;
	label?: string;
	align?: "left" | "right";
	disabled?: boolean;
	className?: string;
}

/**
 * Restrained dropdown button that hands an exported file directly to another
 * tool in browser memory without downloading and re-uploading.
 */
export default function SendToToolMenu({
	targets,
	getFile,
	label = "Send to",
	align = "right",
	disabled = false,
	className = "",
}: SendToToolMenuProps) {
	const { sendFile } = useFileHandoff();
	const [open, setOpen] = useState(false);
	const wrapperRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const onMouseDown = (e: MouseEvent) => {
			if (
				wrapperRef.current &&
				!wrapperRef.current.contains(e.target as Node)
			) {
				setOpen(false);
			}
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpen(false);
		};
		document.addEventListener("mousedown", onMouseDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("mousedown", onMouseDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	const availableTools = targets
		.map((id) => TOOLS.find((t) => t.id === id))
		.filter((t): t is NonNullable<typeof t> => Boolean(t));

	if (availableTools.length === 0) return null;

	return (
		<div
			ref={wrapperRef}
			className={`relative inline-block ${className}`.trim()}
		>
			<button
				type="button"
				disabled={disabled}
				aria-expanded={open}
				aria-haspopup="menu"
				onClick={() => setOpen((prev) => !prev)}
				className="inline-flex items-center gap-1.5 rounded-md border border-neutral-700 bg-[#0c0c0e] px-3 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
			>
				<span>{label}</span>
				<ChevronDown
					className={`h-3.5 w-3.5 text-neutral-400 transition-transform ${
						open ? "rotate-180" : ""
					}`}
				/>
			</button>

			{open && (
				<div
					role="menu"
					className={`absolute bottom-full z-30 mb-1.5 w-52 rounded-md border border-neutral-800 bg-[#0e0e10] p-1 ${
						align === "right" ? "right-0" : "left-0"
					}`}
				>
					{availableTools.map((tool) => (
						<button
							key={tool.id}
							type="button"
							role="menuitem"
							onClick={() => {
								const nextFile = getFile();
								setOpen(false);
								if (nextFile) {
									sendFile(
										tool.id as HandoffToolId,
										nextFile
									);
								}
							}}
							className="flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs text-neutral-200 transition-colors hover:bg-neutral-800 hover:text-white"
						>
							<span>{tool.name}</span>
							<ArrowRight className="h-3 w-3 text-neutral-500" />
						</button>
					))}
				</div>
			)}
		</div>
	);
}
