import type {
	ExtensionAPI,
	Theme,
	ToolRenderContext,
	ToolRenderResultOptions,
	ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { Box, Text, type Component } from "@earendil-works/pi-tui";

const SKIP_TOOLS = new Set(["ask_user_question", "compress"]);
const MAX_SUMMARY = 68;

interface NestedCall {
	name: string;
	status?: string;
}

interface CompactState {
	line?: Text;
	box?: Box;
	baseCall?: Component;
	baseResult?: Component;
}

const EMPTY_COMPONENT: Component = {
	render: () => [],
	invalidate: () => {},
};

function clip(text: string, max = MAX_SUMMARY): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

function fmtDuration(ms: number | undefined): string {
	if (ms === undefined) return "";
	return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function bgFor(theme: Theme, isPartial: boolean, isError: boolean) {
	const color = isPartial ? "toolPendingBg" : isError ? "toolErrorBg" : "toolSuccessBg";
	return (text: string) => theme.bg(color, text);
}

function extractText(result: { content?: Array<{ type: string; text?: string }> } | undefined): string {
	if (!result?.content) return "";
	return result.content
		.filter((c) => c.type === "text" && c.text)
		.map((c) => c.text!)
		.join("\n")
		.trim();
}

function summarizeArgs(toolName: string, args: unknown): string {
	if (!args || typeof args !== "object") return "";
	const a = args as Record<string, unknown>;
	if (typeof a.toolSummary === "string" && a.toolSummary.trim()) return clip(a.toolSummary);
	if (typeof a.command === "string") return clip(a.command);
	if (typeof a.path === "string") {
		const range = a.offset != null ? `:${a.offset}` : "";
		return clip(a.path + range);
	}
	if (typeof a.pattern === "string") return clip(a.pattern);
	if (typeof a.query === "string") return clip(a.query);
	if (toolName === "codemode" && typeof a.code === "string") {
		const firstLine = a.code
			.split(/\r?\n/)
			.map((l) => l.trim())
			.find((l) => l && !l.startsWith("//"));
		return firstLine ? clip(firstLine) : "";
	}
	for (const [k, v] of Object.entries(a)) {
		if (v == null || v === "") continue;
		const val = typeof v === "string" ? v : JSON.stringify(v);
		return clip(`${k}=${val}`);
	}
	return "";
}

function summarizeCalls(calls: NestedCall[]): string {
	const counts = new Map<string, number>();
	let errs = 0;
	for (const c of calls) {
		counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
		if (c.status === "error") errs++;
	}
	const parts: string[] = [];
	for (const [name, n] of counts) {
		parts.push(n > 1 ? `${name}×${n}` : name);
	}
	const suffix = errs > 0 ? ` (${errs} err)` : "";
	return clip(`${calls.length} calls: ${parts.join(", ")}${suffix}`);
}

function formatCompactLine(
	toolName: string,
	args: unknown,
	result: { content?: Array<{ type: string; text?: string }>; details?: any } | undefined,
	isPartial: boolean,
	isError: boolean,
	durationMs: number | undefined,
	theme: Theme,
	context: ToolRenderContext<CompactState>,
): string {
	const icon = isPartial
		? theme.fg("warning", "…")
		: isError
			? theme.fg("error", "✗")
			: theme.fg("success", "✓");
	const title = theme.fg("toolTitle", theme.bold(toolName));

	const calls: NestedCall[] | undefined = Array.isArray(result?.details?.calls)
		? result.details.calls
		: undefined;
	const detail = calls && calls.length > 0 ? summarizeCalls(calls) : summarizeArgs(toolName, args);

	let line = `${icon} ${title}`;
	if (detail) line += ` ${theme.fg("muted", detail)}`;

	if (isError && result) {
		const errLine = extractText(result).split(/\r?\n/).find((l) => l.trim());
		if (errLine) line += ` ${theme.fg("error", "— " + clip(errLine, 56))}`;
	}

	const dur = fmtDuration(durationMs);
	if (dur) line += ` ${theme.fg("dim", dur)}`;
	if (!isPartial && result) {
		const key = context.keyText("app.tools.expand");
		if (key) line += ` ${theme.fg("dim", `(${key})`)}`;
	}
	return line;
}

function fallbackArgsText(toolName: string, args: unknown, theme: Theme): Component {
	const header = theme.fg("toolTitle", theme.bold(toolName));
	if (!args || typeof args !== "object") return new Text(header, 0, 0);
	const lines = [header];
	for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
		const val = typeof v === "string" ? v : JSON.stringify(v, null, 2);
		lines.push(`${theme.fg("muted", k + ":")} ${theme.fg("toolOutput", val)}`);
	}
	return new Text(lines.join("\n"), 0, 0);
}

function fallbackResultText(
	result: { content?: Array<{ type: string; text?: string }> },
	theme: Theme,
): Component {
	const text = extractText(result);
	return text ? new Text(theme.fg("toolOutput", text), 0, 0) : EMPTY_COMPONENT;
}

function wrapRenderer(toolName: string, base: ToolRenderers | undefined): ToolRenderers {
	const baseSelfShell = base?.renderShell === "self";

	return {
		renderShell: "self",

		renderCall(args: unknown, theme: Theme, context: ToolRenderContext<CompactState>): Component {
			if (!context.expanded) {
				const text = formatCompactLine(
					toolName,
					args,
					undefined,
					true,
					context.isError,
					undefined,
					theme,
					context,
				);
				const line = new Text(text, context.outputPad, 0, bgFor(theme, context.isPartial, context.isError));
				context.state.line = line;
				context.state.box = undefined;
				return line;
			}

			context.state.line = undefined;
			const innerCtx: ToolRenderContext = { ...context, lastComponent: context.state.baseCall };
			const inner = base?.renderCall
				? base.renderCall(args, theme, innerCtx)
				: fallbackArgsText(toolName, args, theme);
			context.state.baseCall = inner;

			if (baseSelfShell) {
				context.state.box = undefined;
				return inner;
			}
			const box = new Box(context.outputPad, 1, bgFor(theme, context.isPartial, context.isError));
			box.addChild(inner);
			context.state.box = box;
			return box;
		},

		renderResult(
			result: any,
			options: ToolRenderResultOptions,
			theme: Theme,
			context: ToolRenderContext<CompactState>,
		): Component {
			if (!options.expanded) {
				const text = formatCompactLine(
					toolName,
					context.args,
					result,
					options.isPartial,
					context.isError,
					context.durationMs,
					theme,
					context,
				);
				const bg = bgFor(theme, options.isPartial, context.isError);
				if (context.state.line) {
					context.state.line.setText(text);
					context.state.line.setCustomBgFn(bg);
					return EMPTY_COMPONENT;
				}
				return new Text(text, context.outputPad, 0, bg);
			}

			const innerCtx: ToolRenderContext = { ...context, lastComponent: context.state.baseResult };
			const inner = base?.renderResult
				? base.renderResult(result, options, theme, innerCtx)
				: fallbackResultText(result, theme);
			context.state.baseResult = inner;

			if (baseSelfShell) return inner;
			if (context.state.box) {
				context.state.box.setBgFn(bgFor(theme, options.isPartial, context.isError));
				context.state.box.addChild(inner);
				return EMPTY_COMPONENT;
			}
			const box = new Box(context.outputPad, 1, bgFor(theme, options.isPartial, context.isError));
			box.addChild(inner);
			return box;
		},
	};
}

export default function compactToolsExtension(pi: ExtensionAPI) {
	pi.registerToolRenderer((toolName, next) => {
		if (SKIP_TOOLS.has(toolName)) return next();
		return wrapRenderer(toolName, next());
	});
}
