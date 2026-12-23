import * as vscode from "vscode";
import { EnvCompletionProvider } from "./completions";
import { CONFIG_SECTION } from "./config";
import { UsageDecorator } from "./decorations";
import { EnvIndex, isEnvFile } from "./envIndex";
import {
    EnvDefinitionProvider,
    EnvHoverProvider,
    EnvLinkProvider,
    OPEN_USAGES,
    openUsages,
    showVariables,
} from "./navigation";
import { UsageStatusBar } from "./statusBar";

const SHOW_VARIABLES = "env-intellisense-prime.envIntellisense";

export function activate(context: vscode.ExtensionContext) {
    const index = new EnvIndex();
    const decorator = new UsageDecorator(index);
    const statusBar = new UsageStatusBar(index, SHOW_VARIABLES);
    const refresh = () => {
        decorator.refreshAll();
        statusBar.refresh();
    };

    const allFiles: vscode.DocumentSelector = { pattern: "**/*" };
    const watcher = vscode.workspace.createFileSystemWatcher("**/*");

    context.subscriptions.push(
        index,
        decorator,
        statusBar,
        watcher,
        index.onDidChange(refresh),

        watcher.onDidChange((uri) => index.queueUpdate(uri)),
        watcher.onDidCreate((uri) => index.queueUpdate(uri)),
        watcher.onDidDelete((uri) => index.remove(uri)),

        vscode.window.onDidChangeVisibleTextEditors(refresh),
        vscode.window.onDidChangeActiveTextEditor(refresh),
        vscode.workspace.onDidChangeTextDocument(({ document }) => {
            index.queueUpdate(document.uri);
            // Keep the labels attached to the right lines while typing.
            if (isEnvFile(document.uri)) {
                refresh();
            }
        }),
        // Unsaved edits may have been discarded, so read the file again.
        vscode.workspace.onDidCloseTextDocument((document) =>
            index.queueUpdate(document.uri)
        ),
        vscode.workspace.onDidRenameFiles(() => index.scan()),
        vscode.workspace.onDidChangeWorkspaceFolders(() => index.scan()),
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration(CONFIG_SECTION)) {
                refresh();
                index.scan();
            }
        }),

        vscode.languages.registerCompletionItemProvider(
            allFiles,
            new EnvCompletionProvider(index),
            ...EnvCompletionProvider.triggerCharacters
        ),
        vscode.languages.registerDefinitionProvider(
            allFiles,
            new EnvDefinitionProvider(index)
        ),
        vscode.languages.registerHoverProvider(
            allFiles,
            new EnvHoverProvider(index)
        ),
        vscode.languages.registerDocumentLinkProvider(
            allFiles,
            new EnvLinkProvider()
        ),
        vscode.commands.registerCommand(
            OPEN_USAGES,
            (...args: Parameters<typeof openUsages>[1]) =>
                openUsages(index, args)
        ),
        vscode.commands.registerCommand(SHOW_VARIABLES, () =>
            showVariables(index)
        )
    );

    void index.scan();
    return index;
}

export function deactivate() {}
