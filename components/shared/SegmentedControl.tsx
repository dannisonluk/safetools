"use client";

import React from "react";

export interface SegmentedOption<T extends string> {
	value: T;
	label: string;
	icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
	value: T;
	options: ReadonlyArray<SegmentedOption<T>>;
	onChange: (value: T) => void;
	label: string;
	fullWidth?: boolean;
	className?: string;
}

export default function SegmentedControl<T extends string>({
	value,
	options,
	onChange,
	label,
	fullWidth = false,
	className = "",
}: SegmentedControlProps<T>) {
	return (
		<div
			role="group"
			aria-label={label}
			className={`inline-flex rounded-md border border-neutral-800 bg-[#0c0c0e] p-0.5 ${
				fullWidth ? "w-full" : ""
			} ${className}`.trim()}
		>
			{options.map((option) => {
				const active = value === option.value;
				return (
					<button
						key={option.value}
						type="button"
						aria-pressed={active}
						onClick={() => onChange(option.value)}
						className={`inline-flex items-center justify-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors ${
							fullWidth ? "flex-1" : ""
						} ${
							active
								? "bg-neutral-800 text-white"
								: "text-neutral-400 hover:text-neutral-200"
						}`}
					>
						{option.icon}
						<span>{option.label}</span>
					</button>
				);
			})}
		</div>
	);
}
