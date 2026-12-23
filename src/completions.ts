import * as vscode from "vscode";
import { EnvIndex, isEnvFile } from "./envIndex";
import { usageLabel } from "./format";
import { getSourceKind } from "./references";

// Each pattern ends with the part of the name that has been typed so far.
const DOTTED = /\benv\s*!?\??\.(\w*)$/i;
const QUOTED =
    /(?:\b\w{0,40}env\w{0,40}(?:\(\))?(?:(?:\??\.|::|->)\w+)?[!?]?\s*(?:<[^<>()]*>)?\s*[([]|\bconfig\w{0,40}\.get\w*(?:<[^<>()]*>)?\()\s*["'`]([\w.-]*)$/i;
const INTERPOLATED = /(?<![\\$\w])\$(?:\{|env:|\{env:)?(\w*)$/i;

/** Suggest variable names after `process.env.`, `getenv("`, `${` and so on. */
export class EnvCompletionProvider implements vscode.CompletionItemProvider {
    static readonly triggerCharacters = [".", '"', "'", "`", "$", "{", ":"];

    constructor(private readonly index: EnvIndex) {}

    provideCompletionItems(
        document: vscode.TextDocument,
        position: vscode.Position
    ): vscode.CompletionItem[] | undefined {
        const prefix = document
            .lineAt(position)
            .text.substring(0, position.character)
            .slice(-200);
        const fileName = document.uri.path.split("/").pop() ?? "";
        const interpolates =
            isEnvFile(document.uri) || getSourceKind(fileName) === "config";

        const quoted = QUOTED.exec(prefix);
        const match =
            quoted ??
            DOTTED.exec(prefix) ??
            (interpolates ? INTERPOLATED.exec(prefix) : null);
        if (!match) {
            return undefined;
        }

        const range = new vscode.Range(
            position.translate(0, -match[1].length),
            position
        );
        // Names such as `my-key` are only valid inside quotes.
        const names = quoted
            ? this.index.names
            : this.index.names.filter((name) => /^[A-Za-z_]\w*$/.test(name));

        return names.map((name) => {
            const item = new vscode.CompletionItem(
                name,
                vscode.CompletionItemKind.Variable
            );
            const files = this.index
                .definitionsOf(name)
                .map((entry) => vscode.workspace.asRelativePath(entry.uri));
            item.range = range;
            item.detail = [...new Set(files)].join(", ");
            item.documentation = usageLabel(this.index.usagesOf(name).length);
            return item;
        });
    }
}
