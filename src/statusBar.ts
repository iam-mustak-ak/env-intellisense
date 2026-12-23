import * as vscode from "vscode";
import { EnvIndex, isEnvFile } from "./envIndex";
import { parseEnv } from "./envParser";

/** Totals for the active env file, shown in the status bar. */
export class UsageStatusBar implements vscode.Disposable {
    private readonly item = vscode.window.createStatusBarItem(
        "env-intellisense-prime.usage",
        vscode.StatusBarAlignment.Right,
        100
    );

    constructor(private readonly index: EnvIndex, command: string) {
        this.item.name = "Env Intellisense";
        this.item.tooltip = "Show environment variable usage";
        this.item.command = command;
    }

    refresh() {
        const document = vscode.window.activeTextEditor?.document;
        if (!document || !this.index.ready || !isEnvFile(document.uri)) {
            this.item.hide();
            return;
        }
        const keys = new Set(parseEnv(document.getText()).map((e) => e.key));
        const unused = [...keys].filter(
            (key) => this.index.usagesOf(key).length === 0
        ).length;
        this.item.text =
            `$(symbol-variable) ${keys.size} env` +
            (unused > 0 ? `  $(warning) ${unused} unused` : "");
        this.item.show();
    }

    dispose() {
        this.item.dispose();
    }
}
