"use client";

import React, {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useRef,
} from "react";
import { useRouter } from "next/navigation";
import { TOOLS } from "@/config/tools";

export type HandoffToolId =
	| "everything2pdf"
	| "pdfslicer"
	| "pdfredactor"
	| "metadatacleaner"
	| "watermark"
	| "protectpdf";

interface PendingHandoff {
	target: HandoffToolId;
	file: File;
}

interface FileHandoffContextValue {
	sendFile: (target: HandoffToolId, file: File) => void;
	consumeFile: (target: HandoffToolId) => File | null;
}

const FileHandoffContext = createContext<FileHandoffContextValue | null>(null);

/**
 * Strictly in-memory handoff store for passing a generated PDF directly
 * between tools during client-side navigation. Nothing is persisted to
 * browser storage or sent over the network.
 */
export function FileHandoffProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	const router = useRouter();
	const pendingRef = useRef<PendingHandoff | null>(null);

	const sendFile = useCallback(
		(target: HandoffToolId, file: File) => {
			const tool = TOOLS.find((item) => item.id === target);
			if (!tool) return;
			pendingRef.current = { target, file };
			router.push(tool.href);
		},
		[router]
	);

	const consumeFile = useCallback((target: HandoffToolId): File | null => {
		const pending = pendingRef.current;
		if (!pending || pending.target !== target) return null;
		pendingRef.current = null;
		return pending.file;
	}, []);

	const value = useMemo(
		() => ({ sendFile, consumeFile }),
		[sendFile, consumeFile]
	);

	return (
		<FileHandoffContext.Provider value={value}>
			{children}
		</FileHandoffContext.Provider>
	);
}

export function useFileHandoff(): FileHandoffContextValue {
	const ctx = useContext(FileHandoffContext);
	if (!ctx) {
		throw new Error(
			"useFileHandoff must be used within a FileHandoffProvider."
		);
	}
	return ctx;
}
