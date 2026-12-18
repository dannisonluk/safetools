"use client";

import React, { useState } from "react";
import { Layers2, Square } from "lucide-react";
import SquareEditor from "@/components/instasquare/editor/SquareEditor";
import StitchEditor from "@/components/instasquare/editor/StitchEditor";
import SegmentedControl, {
	type SegmentedOption,
} from "@/components/shared/SegmentedControl";
import ToolHeader from "@/components/shared/ToolHeader";

type EditorMode = "square" | "stitch";

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<EditorMode>> = [
	{
		value: "square",
		label: "Square Mode",
		icon: <Square className="h-3.5 w-3.5" />,
	},
	{
		value: "stitch",
		label: "Stitch Mode",
		icon: <Layers2 className="h-3.5 w-3.5" />,
	},
];

export default function EditorPage() {
	const [mode, setMode] = useState<EditorMode>("square");

	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<ToolHeader
					title="InstaSquare Editor"
					description="Crop, fill, blur-fill, or stitch two photos into square frames and export PNG locally."
					privacyMessage="Your images are processed locally and never leave your device."
					actions={
						<SegmentedControl
							label="Editor mode"
							value={mode}
							options={MODE_OPTIONS}
							onChange={setMode}
						/>
					}
				/>

				<div>{mode === "square" ? <SquareEditor /> : <StitchEditor />}</div>
			</div>
		</div>
	);
}
