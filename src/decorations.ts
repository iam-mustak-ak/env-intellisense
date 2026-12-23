import * as vscode from "vscode";
import { getConfig } from "./config";
import { EnvIndex, isEnvFile } from "./envIndex";
import { parseEnv } from "./envParser";
import { fileSummary, usageLabel } from "./format";

// The decoration API has no padding or radius options. `textDecoration` is
// written to the stylesheet as is, so further CSS can be appended to it.
const PILL_CSS =
    "none; border-radius: 999px; padding: 0.1em 0.7em; font-size: 0.85em; font-weight: 600;";
const FILES_CSS = "none; font-size: 0.9em;";

function createPill(color: string) {
    return vscode.window.createTextEditorDecorationType({
        rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
        before: {
            margin: "0 0 0 2em",
            color: new vscode.ThemeColor(`envIntellisense.${color}Foreground`),
            backgroundColor: new vscode.ThemeColor(
                `envIntellisense.${color}Background`
            ),
            textDecoration: PILL_CSS,
        },
        after: {
            margin: "0 0 0 0.8em",
            color: new vscode.ThemeColor("editorCodeLens.foreground"),
            textDecoration: FILES_CSS,
        },
    });
}

/** Shows a usage pill and the files using each variable in env files. */
export class UsageDecorator implements vscode.Disposable {
    private readonly used = createPill("used");
    private readonly unused = createPill("unused");

    constructor(private readonly index: EnvIndex) {}

    refreshAll() {
        for (const editor of vscode.window.visibleTextEditors) {
            this.refresh(editor);
        }
    }

    refresh(editor: vscode.TextEditor) {
        const { document } = editor;
        const { inlineUsage, maxFiles } = getConfig();
        const used: vscode.DecorationOptions[] = [];
        const unused: vscode.DecorationOptions[] = [];

        if (inlineUsage && this.index.ready && isEnvFile(document.uri)) {
            for (const entry of parseEnv(document.getText())) {
                const usages = this.index.usagesOf(entry.key);
                const files = usages.map((usage) =>
                    vscode.workspace.asRelativePath(usage.uri)
                );
                const end = document.lineAt(entry.line).range.end;
                (usages.length > 0 ? used : unused).push({
                    range: new vscode.Range(end, end),
                    renderOptions: {
                        before: { contentText: usageLabel(usages.length) },
                        after: { contentText: fileSummary(files, maxFiles) },
                    },
                });
            }
        }

        editor.setDecorations(this.used, used);
        editor.setDecorations(this.unused, unused);
    }

    dispose() {
        this.used.dispose();
        this.unused.dispose();
    }
}
