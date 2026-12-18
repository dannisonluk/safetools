import React from "react";
import type { LucideIcon } from "lucide-react";

interface DropOverlayProps {
	active: boolean;
	label: string;
	icon: LucideIcon;
}

/**
 * Full-viewport overlay shown while dragging files over a tool page.
 */
export default function DropOverlay({
	active,
	label,
	icon: Icon,
}: DropOverlayProps) {
	if (!active) return null;

	return (
		<div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-2 border-dashed border-brand bg-black/80">
			<div className="rounded-lg border border-neutral-700 bg-[#0e0e10] px-6 py-4 text-center">
				<Icon className="mx-auto mb-2 h-6 w-6 text-brand" />
				<p className="text-sm font-medium text-white">{label}</p>
			</div>
		</div>
	);
}
