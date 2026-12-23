import * as vscode from "vscode";

export const CONFIG_SECTION = "envIntellisense";

export function getConfig() {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
    return {
        envFileNames: config.get<string[]>("envFileNames", []),
        excludeFolders: config.get<string[]>("excludeFolders", []),
        inlineUsage: config.get<boolean>("inlineUsage.enabled", true),
        maxFiles: config.get<number>("inlineUsage.maxFiles", 3),
    };
}
