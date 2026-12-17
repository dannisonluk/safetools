"use client";

import React from "react";
import { MotionConfig } from "framer-motion";

/**
 * Honours the OS "reduce motion" setting for every framer-motion animation
 * in the app (transforms/layout animations are skipped, opacity is kept).
 */
export default function MotionProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
