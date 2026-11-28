# pi-compact-tool

A 244-line, single-file, zero-dependency [Pi](https://pi.dev) extension that collapses tool calls into a clean, single-line summary by default — keeping long agent tool chains easy to scroll and read.

## Preview

![Collapsed tool calls in Pi with thinking blocks hidden](assets/preview.png)

Collapsed (default):

```text
 ✓ codemode 3 calls: read×2, bash 1.2s (ctrl+o)
 ✓ read src/index.ts:1 14ms (ctrl+o)
 ✗ bash npm test — 1 test failed 840ms (ctrl+o)
```

Expanded (click any row or press `Ctrl+O`):

Delegates directly back to each tool's built-in renderer with full syntax-highlighted code, diffs, and output.

## Install

```bash
pi install git:github.com/ShinnAshian/pi-compact-tool
```

Or try it for a single session without modifying your settings:

```bash
pi -e git:github.com/ShinnAshian/pi-compact-tool
```

Then run `/reload` (or restart Pi).

## Behavior

- **Single-line collapsed rows**: Removes vertical box padding and summarizes arguments, nested `codemode` calls, duration, and status.
- **Errors stay visible**: Failed tool calls highlight in red and include the first line of the error message even while collapsed.
- **Zero-loss expansion**: Left-click any tool row to toggle that row, or press `Ctrl+O` to toggle all tool rows globally.
- **Passthrough**: `ask_user_question` and `compress` keep their native rendering.

## Tip

Pair with Pi's built-in shortcuts for clean transcript navigation:

- `Ctrl+T` — Toggle thinking block visibility
- `Ctrl+O` — Expand / collapse all tool outputs
- `Ctrl+Up` / `Ctrl+Down` — Jump between user prompts and final assistant responses (fullscreen mode)

## License

MIT
