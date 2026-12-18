"use client";

import React from "react";
import {
	AlertCircle,
	CheckCircle2,
	Download,
	FileText,
	Image as ImageIcon,
	Loader2,
	X,
} from "lucide-react";
import {
	formatFileSize,
	type CleanResult,
	type FileFormat,
	type FindingKind,
	type MetadataFinding,
	type ScanResult,
} from "@/utils/metadatacleaner";
import SendToToolMenu from "@/components/shared/SendToToolMenu";
import { downloadBlob } from "@/utils/shared/download";

export type ItemStatus = "scanning" | "ready" | "cleaning" | "done" | "error";

export interface CleanerItem {
	id: string;
	file: File;
	status: ItemStatus;
	scan?: ScanResult;
	result?: CleanResult;
	error?: string;
}

const FORMAT_LABELS: Record<FileFormat, string> = {
	jpeg: "JPG",
	png: "PNG",
	webp: "WEBP",
	pdf: "PDF",
};

const KIND_LABELS: Record<FindingKind, string> = {
	location: "Location",
	identity: "Identity",
	device: "Device",
	software: "Software",
	date: "Date",
	ai: "AI",
	other: "Info",
};

const HIGHLIGHT_KINDS = new Set<FindingKind>(["location", "identity", "ai"]);

function FindingsList({ findings }: { findings: MetadataFinding[] }) {
	return (
		<ul className="mt-3 space-y-1.5">
			{findings.map((finding, index) => (
				<li
					key={`${finding.label}-${index}`}
					className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs"
				>
					<span
						className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[11px] ${
							HIGHLIGHT_KINDS.has(finding.kind)
								? "border-brand/40 bg-brand/10 text-blue-300"
								: "border-neutral-800 bg-neutral-900 text-neutral-400"
						}`}
					>
						{KIND_LABELS[finding.kind]}
					</span>
					<span className="shrink-0 text-neutral-400">
						{finding.label}
					</span>
					<span className="min-w-0 break-words text-neutral-100">
						{finding.value}
					</span>
				</li>
			))}
		</ul>
	);
}

export default function MetadataItemCard({
	item,
	removeAttachments,
	onRemove,
}: {
	item: CleanerItem;
	removeAttachments: boolean;
	onRemove: (id: string) => void;
}) {
	const isPdf = item.scan?.format === "pdf" || /\.pdf$/i.test(item.file.name);
	const FormatIcon = isPdf ? FileText : ImageIcon;
	const formatLabel = item.scan
		? FORMAT_LABELS[item.scan.format]
		: isPdf
			? "PDF"
			: "IMG";
	const busy = item.status === "cleaning";
	const attachmentCount = item.scan?.attachments?.length ?? 0;

	return (
		<li className="rounded-lg border border-neutral-800 bg-[#0c0c0e] p-4">
			<div className="flex items-start gap-3">
				<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-neutral-900">
					<FormatIcon className="h-4 w-4 text-neutral-300" />
				</div>
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
						<p className="min-w-0 max-w-full truncate text-sm font-medium text-white">
							{item.file.name}
						</p>
						<span className="rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">
							{formatLabel}
						</span>
						<span className="font-mono text-xs text-neutral-500">
							{formatFileSize(item.file.size)}
						</span>
					</div>

					{item.status === "scanning" && (
						<p className="mt-2 flex items-center gap-2 text-xs text-neutral-400">
							<Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
							Reading metadata…
						</p>
					)}

					{item.status === "cleaning" && (
						<p className="mt-2 flex items-center gap-2 text-xs text-neutral-400">
							<Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
							Removing metadata…
						</p>
					)}

					{item.status === "error" && (
						<p className="mt-2 flex items-start gap-2 text-xs text-red-300">
							<AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
							<span>
								{item.error ??
									"Something went wrong with this file."}
							</span>
						</p>
					)}

					{item.status === "ready" && item.scan && (
						<>
							{item.scan.findings.length > 0 ? (
								<FindingsList findings={item.scan.findings} />
							) : (
								<p className="mt-2 text-xs text-neutral-400">
									No embedded metadata found. Cleaning is
									still safe — the file is re-checked and any
									hidden blocks are stripped.
								</p>
							)}

							<div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
								{item.scan.present.length > 0 && (
									<span>
										Will remove:{" "}
										<span className="text-neutral-300">
											{item.scan.present.join(" · ")}
										</span>
									</span>
								)}
								{item.scan.kept.length > 0 && (
									<span>
										Kept:{" "}
										<span className="text-neutral-300">
											{item.scan.kept.join(" · ")}
										</span>
									</span>
								)}
								{attachmentCount > 0 && (
									<span>
										Embedded files:{" "}
										<span className="text-neutral-300">
											{attachmentCount}{" "}
											{removeAttachments
												? "will be removed"
												: "kept unless you tick the option below"}
										</span>
									</span>
								)}
							</div>

							{item.scan.notes?.map((note) => (
								<p
									key={note}
									className="mt-2 text-xs text-neutral-400"
								>
									{note}
								</p>
							))}
						</>
					)}

					{item.status === "done" && item.result && (
						<div className="mt-3 flex flex-wrap items-center justify-between gap-3">
							<div className="min-w-0 text-xs text-neutral-400">
								<span className="inline-flex items-center gap-1 font-medium text-white">
									<CheckCircle2 className="h-3.5 w-3.5 text-brand" />
									Cleaned
								</span>{" "}
								·{" "}
								<span className="font-mono">
									{formatFileSize(item.result.bytesBefore)} →{" "}
									{formatFileSize(item.result.bytesAfter)}
								</span>
								{item.result.removed.length > 0 ? (
									<span>
										{" "}
										· removed{" "}
										{item.result.removed.join(", ")}
									</span>
								) : (
									<span> · nothing to remove</span>
								)}
							</div>
							<div className="flex flex-wrap items-center gap-2">
								{isPdf && (
									<SendToToolMenu
										targets={["watermark", "protectpdf"]}
										getFile={() =>
											new File(
												[item.result!.blob],
												item.result!.name,
												{ type: "application/pdf" }
											)
										}
									/>
								)}
								<button
									type="button"
									onClick={() =>
										downloadBlob(
											item.result!.blob,
											item.result!.name
										)
									}
									className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand/90"
								>
									<Download className="h-3.5 w-3.5" />
									Download
								</button>
							</div>
						</div>
					)}
				</div>

				<button
					type="button"
					onClick={() => onRemove(item.id)}
					disabled={busy}
					aria-label={`Remove ${item.file.name}`}
					className="rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-red-950/60 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
				>
					<X className="h-4 w-4" />
				</button>
			</div>
		</li>
	);
}
