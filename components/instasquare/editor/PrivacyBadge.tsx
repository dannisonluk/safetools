"use client";

import React from "react";
import PrivacyNotice from "@/components/shared/PrivacyNotice";

export default function PrivacyBadge() {
	return (
		<div className="mb-6">
			<PrivacyNotice message="Your images are processed locally and never leave your device." />
		</div>
	);
}
