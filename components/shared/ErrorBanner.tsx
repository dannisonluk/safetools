"use client";

import React from "react";
import { AlertCircle, X } from "lucide-react";

interface ErrorBannerProps {
	message: string;
	onDismiss?: () => void;
	className?: string;
}

/**
 * Accessible inline alert banner for recoverable tool errors.
 */
export default function ErrorBanner({
	message,
	onDismiss,
	className = "",
}: ErrorBannerProps) {
	return (
		<div
			role="alert"
			className={`flex items-start gap-2.5 rounded-lg border border-red-900/80 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200 ${className}`.trim()}
		>
			<AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
			<span className="min-w-0 flex-1 break-words">{message}</span>
			{onDismiss && (
				<button
					type="button"
					onClick={onDismiss}
					aria-label="Dismiss error"
					className="shrink-0 rounded p-0.5 text-red-300/70 transition-colors hover:text-red-100"
				>
					<X className="h-4 w-4" />
				</button>
			)}
		</div>
	);
}
