import React from "react";
import { Lock } from "lucide-react";

interface PrivacyNoticeProps {
	message?: string;
	className?: string;
}

/**
 * Quiet inline reminder that processing stays on the user's device.
 */
export default function PrivacyNotice({
	message = "Runs locally in your browser. Files never leave this device.",
	className = "",
}: PrivacyNoticeProps) {
	return (
		<p
			className={`inline-flex items-center gap-1.5 text-xs text-neutral-400 ${className}`.trim()}
		>
			<Lock className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
			<span>{message}</span>
		</p>
	);
}
