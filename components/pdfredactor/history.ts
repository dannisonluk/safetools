import type {
	RedactionRect,
	RedactionsByPage,
} from "@/utils/pdfredactor/redaction";

export interface HistoryState {
	past: RedactionsByPage[];
	present: RedactionsByPage;
	future: RedactionsByPage[];
}

export type HistoryAction =
	| { type: "reset"; pageCount: number }
	| { type: "commitPage"; pageIndex: number; rects: RedactionRect[] }
	| { type: "clearAll" }
	| { type: "undo" }
	| { type: "redo" };

export const EMPTY_HISTORY: HistoryState = { past: [], present: [], future: [] };
export const EMPTY_RECTS: RedactionRect[] = [];
const MAX_HISTORY = 50;

export function historyReducer(
	state: HistoryState,
	action: HistoryAction
): HistoryState {
	switch (action.type) {
		case "reset":
			return {
				past: [],
				present: Array.from(
					{ length: Math.max(0, action.pageCount) },
					() => []
				),
				future: [],
			};
		case "commitPage": {
			if (
				action.pageIndex < 0 ||
				action.pageIndex >= state.present.length
			) {
				return state;
			}
			if (state.present[action.pageIndex] === action.rects) return state;
			const next = state.present.map((rects, index) =>
				index === action.pageIndex ? action.rects : rects
			);
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: next,
				future: [],
			};
		}
		case "clearAll": {
			if (!state.present.some((page) => page.length > 0)) return state;
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: state.present.map(() => []),
				future: [],
			};
		}
		case "undo": {
			if (state.past.length === 0) return state;
			const previous = state.past[state.past.length - 1];
			return {
				past: state.past.slice(0, -1),
				present: previous,
				future: [state.present, ...state.future],
			};
		}
		case "redo": {
			if (state.future.length === 0) return state;
			const [next, ...rest] = state.future;
			return {
				past: [...state.past, state.present].slice(-MAX_HISTORY),
				present: next,
				future: rest,
			};
		}
		default:
			return state;
	}
}
