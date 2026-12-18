import React from "react";
import PrivacyNotice from "./PrivacyNotice";

interface ToolHeaderProps {
	title: string;
	description: string;
	privacyMessage?: string;
	actions?: React.ReactNode;
	className?: string;
}

/**
 * Standard left-aligned tool header used across all single-purpose tools.
 */
export default function ToolHeader({
	title,
	description,
	privacyMessage,
	actions,
	className = "",
}: ToolHeaderProps) {
	return (
		<header
			className={`mb-8 border-b border-neutral-800 pb-6 ${className}`.trim()}
		>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
						{title}
					</h1>
					<p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-neutral-400">
						{description}
					</p>
				</div>
				{actions && (
					<div className="flex shrink-0 items-center gap-2">
						{actions}
					</div>
				)}
			</div>
			<PrivacyNotice message={privacyMessage} className="mt-3" />
		</header>
	);
}
