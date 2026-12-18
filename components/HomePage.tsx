"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import {
	Shield,
	Lock,
	Zap,
	FileText,
	FilePlus2,
	ChevronRight,
	Camera,
	Scissors,
	Highlighter,
	FileSearch,
	FileLock2,
	Stamp,
} from "lucide-react";

const tools = [
	{
		id: "instasquare",
		title: "InstaSquare",
		description: "Perfect square photos for Instagram",
		icon: Camera,
		link: "/instasquare",
	},
	{
		id: "combinepdf",
		title: "CombinePDF",
		description: "Merge multiple PDFs into one document instantly",
		icon: FileText,
		link: "/combinepdf",
	},
	{
		id: "everything2pdf",
		title: "Everything2PDF",
		description: "Combine images and PDFs into a single PDF document",
		icon: FilePlus2,
		link: "/everything2pdf",
	},
	{
		id: "pdfslicer",
		title: "PDF Slicer",
		description:
			"Keep only the pages you want — extract complete pages into a new PDF",
		icon: Scissors,
		link: "/pdfslicer",
	},
	{
		id: "pdfredactor",
		title: "PDF Redactor",
		description:
			"Permanently black out confidential details before sharing a PDF",
		icon: Highlighter,
		link: "/pdfredactor",
	},
	{
		id: "metadatacleaner",
		title: "Metadata Cleaner",
		description:
			"See and strip hidden EXIF, GPS, XMP and document info from photos and PDFs",
		icon: FileSearch,
		link: "/metadatacleaner",
	},
	{
		id: "protectpdf",
		title: "PDF Protector",
		description:
			"Add an open password to a PDF with AES-256 encryption, right in your browser",
		icon: FileLock2,
		link: "/protectpdf",
	},
	{
		id: "watermark",
		title: "Watermark",
		description:
			"Stamp text or a logo across PDFs and images — tiled or centred, with opacity and rotation",
		icon: Stamp,
		link: "/watermark",
	},
];

const trustItems = [
	{
		title: "100% Offline",
		description:
			"Everything runs in your browser. Your data never touches our servers.",
		icon: Lock,
	},
	{
		title: "Lightning Fast",
		description:
			"No upload wait times. Process files instantly on your device.",
		icon: Zap,
	},
	{
		title: "No AI Training",
		description:
			"Your data is never used to train AI models. Complete privacy guaranteed.",
		icon: Shield,
	},
];

export default function HomePage() {
	return (
		<div className="bg-black">
			<div className="relative min-h-[calc(100vh-64px)] bg-black overflow-hidden">
				<div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full py-20">
					<motion.div
						initial={{ opacity: 0, y: 20 }}
						animate={{ opacity: 1, y: 0 }}
						className="text-center mb-16"
					>
						<motion.div
							initial={{ scale: 0 }}
							animate={{ scale: 1 }}
							transition={{
								type: "spring",
								stiffness: 260,
								damping: 20,
							}}
							className="inline-block mb-6"
						>
							<Image
								src="/logo.png"
								alt="Safetools logo"
								width={80}
								height={80}
								className="h-20 w-20 rounded-2xl"
							/>
						</motion.div>

						<h1 className="text-4xl lg:text-7xl font-bold text-white mb-6">
							<span className="text-brand">Privacy-First</span>
							<br />
							<span className="text-3xl lg:text-5xl">
								Online Tools Suite
							</span>
						</h1>

						<p className="text-xl text-gray-300 mb-8 max-w-3xl mx-auto">
							Powerful browser-based tools that work entirely
							offline. No uploads, no cloud storage, no tracking,
							no AI training on your data. Your files never leave
							your device.
						</p>

						<div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-16 mb-20">
							{trustItems.map((item, index) => {
								const Icon = item.icon;
								return (
									<motion.div
										key={item.title}
										initial={{ opacity: 0, y: 20 }}
										animate={{ opacity: 1, y: 0 }}
										transition={{
											delay: 0.1 * (index + 1),
										}}
										className="bg-white/5 rounded-2xl p-6 border border-white/10"
									>
										<div className="flex items-center justify-center mb-3">
											<div className="w-10 h-10 bg-brand/15 rounded-lg flex items-center justify-center mr-3">
												<Icon className="w-5 h-5 text-brand" />
											</div>
											<h2 className="text-lg font-semibold text-white">
												{item.title}
											</h2>
										</div>
										<p className="text-gray-400 text-sm">
											{item.description}
										</p>
									</motion.div>
								);
							})}
						</div>
					</motion.div>

					<div
						id="tools"
						className="scroll-mt-20"
					>
						<motion.h2
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							transition={{ delay: 0.4 }}
							className="text-3xl font-bold text-white text-center mb-12"
						>
							Available Tools
						</motion.h2>

						<div className="flex flex-wrap justify-center gap-6">
							{tools.map((tool, index) => {
								const Icon = tool.icon;
								return (
									<Link
										key={tool.id}
										href={tool.link}
										className="group w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]"
									>
										<motion.div
											initial={{ opacity: 0, y: 20 }}
											animate={{ opacity: 1, y: 0 }}
											transition={{
												delay: 0.1 * index,
											}}
											whileHover={{ y: -5 }}
											className="relative bg-white/5 rounded-2xl p-6 border border-white/10 hover:border-brand/60 transition-colors h-full"
										>
											<div className="flex items-start justify-between mb-4">
												<div className="w-12 h-12 bg-brand rounded-xl flex items-center justify-center">
													<Icon className="w-6 h-6 text-white" />
												</div>
											</div>

											<h3 className="text-xl font-semibold text-white mb-3">
												{tool.title}
											</h3>

											<p className="text-gray-400 text-sm mb-4">
												{tool.description}
											</p>

											<div className="flex items-center text-sm font-medium text-white">
												Open Tool
												<ChevronRight className="ml-1 w-4 h-4 text-brand transition-transform group-hover:translate-x-1" />
											</div>
										</motion.div>
									</Link>
								);
							})}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
