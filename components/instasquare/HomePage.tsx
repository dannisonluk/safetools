"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
	Shield,
	Lock,
	Zap,
	Sparkles,
	ChevronRight,
	BookOpen,
} from "lucide-react";

const features = [
	{
		title: "100% Private",
		description:
			"All processing happens in your browser. No uploads, no storage, no AI training.",
		icon: Lock,
	},
	{
		title: "Lightning Fast",
		description:
			"Instant processing with no server delays. Edit and download in seconds.",
		icon: Zap,
	},
	{
		title: "Pro Features",
		description:
			"Multiple square modes, image stitching, and high-quality exports up to 4K.",
		icon: Sparkles,
	},
];

export default function HomePage() {
	return (
		<div className="bg-black">
			<div className="min-h-[calc(100vh-64px)] bg-black relative overflow-hidden flex items-center">
				<div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full my-8 md:mb-0">
					<motion.div
						initial={{ opacity: 0, y: 20 }}
						animate={{ opacity: 1, y: 0 }}
						className="text-center"
					>
						<h1 className="text-3xl lg:text-7xl font-bold text-white mb-6">
							<span className="mb-2 block text-5xl lg:text-7xl text-brand">
								No AI Dataset
							</span>
							Format your photos
						</h1>

						<p className="text-xl text-gray-300 mb-8 max-w-2xl mx-auto">
							Image formatting for Instagram Posts. Create perfect
							squares, combine photos, while keeping your photos
							100% private.
						</p>

						<div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
							<Link
								href="/instasquare/editor"
								className="inline-flex items-center justify-center px-8 py-4 bg-brand text-white font-semibold rounded-xl hover:bg-brand/90 transition-colors"
							>
								Start Editing
								<ChevronRight className="ml-2 w-5 h-5" />
							</Link>
							<Link
								href="/instasquare/privacy"
								className="inline-flex items-center justify-center px-8 py-4 bg-white/10 text-white font-semibold rounded-xl hover:bg-white/20 transition-colors"
							>
								<Shield className="mr-2 w-5 h-5" />
								Privacy First
							</Link>
						</div>

						<div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-16">
							{features.map((feature, index) => {
								const Icon = feature.icon;
								return (
									<motion.div
										key={feature.title}
										initial={{ opacity: 0, y: 20 }}
										animate={{ opacity: 1, y: 0 }}
										transition={{ delay: 0.1 * (index + 1) }}
										className="bg-white/5 rounded-2xl p-6 border border-white/10"
									>
										<div className="flex items-center justify-center mb-3">
											<div className="w-10 h-10 bg-brand/15 rounded-lg flex items-center justify-center mr-3">
												<Icon className="w-5 h-5 text-brand" />
											</div>
											<h2 className="text-lg font-semibold text-white">
												{feature.title}
											</h2>
										</div>
										<p className="text-gray-400 text-sm">
											{feature.description}
										</p>
									</motion.div>
								);
							})}
						</div>

						<Link
							href="/instasquare/how-to-use"
							className="mt-10 inline-flex items-center text-sm font-medium text-gray-300 hover:text-white transition-colors"
						>
							<BookOpen className="mr-2 w-4 h-4 text-brand" />
							How to use InstaSquare
						</Link>
					</motion.div>
				</div>
			</div>
		</div>
	);
}
