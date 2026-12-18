"use client";

import React from "react";
import { ImageIcon } from "lucide-react";
import Image from "next/image";

interface ImagePreviewProps {
	url: string | null;
	alt: string;
	label?: string;
	emptyText?: string;
	className?: string;
}

export default function ImagePreview({
	url,
	alt,
	label,
	emptyText,
	className = "",
}: ImagePreviewProps) {
	return (
		<div className={className}>
			{label && (
				<div className="mb-2 flex items-center justify-between">
					<span className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">
						{label}
					</span>
				</div>
			)}
			<div className="relative aspect-square overflow-hidden rounded-lg border border-neutral-800 bg-[#050506]">
				{url ? (
					<Image
						src={url}
						alt={alt}
						fill
						unoptimized
						className="object-contain"
					/>
				) : (
					<div className="flex h-full w-full items-center justify-center p-4 text-neutral-500">
						<div className="text-center">
							<ImageIcon className="mx-auto mb-2 h-7 w-7 text-neutral-700" />
							<p className="text-xs">
								{emptyText ??
									(alt === "Result"
										? "Generate to preview"
										: "No image selected")}
							</p>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
