import * as vscode from "vscode";
import { EnvIndex, isEnvFile, Located, referencesIn } from "./envIndex";
import { EnvEntry, parseEnv } from "./envParser";
import { usageLabel } from "./format";
import { EnvReference } from "./references";

const MAX_HOVER_USAGES = 15;

/** Internal command behind the links created by `EnvLinkProvider`. */
export const OPEN_USAGES = "env-intellisense-prime.openUsages";

// The URLs that VS Code itself turns into links.
const URL_PATTERN = /\b(?:https?|file):\/\/[^\s"'`]+/gi;

type Target = {
    name: string;
    range: vscode.Range;
    /** Whether the cursor is on a definition or on a reference. */
    isDefinition: boolean;
};

function usageRange(usage: EnvReference) {
    return new vscode.Range(usage.line, usage.start, usage.line, usage.end);
}

function entryRange(entry: EnvEntry) {
    return new vscode.Range(entry.line, entry.keyStart, entry.line, entry.keyEnd);
}

/** The env variable at `position`, in an env file or in source code. */
function targetAt(
    document: vscode.TextDocument,
    position: vscode.Position
): Target | undefined {
    const text = document.getText();

    // Checked first, so that `${VAR}` inside a value refers to VAR.
    for (const reference of referencesIn(document.uri, text)) {
        const range = usageRange(reference);
        if (range.contains(position)) {
            return { name: reference.name, range, isDefinition: false };
        }
    }

    if (isEnvFile(document.uri)) {
        for (const entry of parseEnv(text)) {
            // Anywhere on the assignment counts, not only the key.
            const range = new vscode.Range(
                new vscode.Position(entry.line, entry.keyStart),
                document.lineAt(entry.endLine).range.end
            );
            if (range.contains(position)) {
                return { name: entry.key, range, isDefinition: true };
            }
        }
    }
    return undefined;
}

/** Env key → its usages; reference in code → the env files defining it. */
export class EnvDefinitionProvider implements vscode.DefinitionProvider {
    constructor(private readonly index: EnvIndex) {}

    provideDefinition(
        document: vscode.TextDocument,
        position: vscode.Position
    ): vscode.LocationLink[] | undefined {
        const target = targetAt(document, position);
        if (!target) {
            return undefined;
        }
        // Ctrl + Click on a URL is handled by EnvLinkProvider. Answering here
        // as well would navigate twice.
        if (
            target.isDefinition &&
            urlRanges(document, position.line).some((r) => r.contains(position))
        ) {
            return undefined;
        }
        const locations = target.isDefinition
            ? this.index
                  .usagesOf(target.name)
                  .map((u) => ({ uri: u.uri, range: usageRange(u) }))
            : this.index
                  .definitionsOf(target.name)
                  .map((e) => ({ uri: e.uri, range: entryRange(e) }));

        return locations.map(({ uri, range }) => ({
            originSelectionRange: target.range,
            targetUri: uri,
            targetRange: range,
        }));
    }
}

function urlRanges(document: vscode.TextDocument, line: number) {
    return [...document.lineAt(line).text.matchAll(URL_PATTERN)].map(
        (match) =>
            new vscode.Range(
                line,
                match.index,
                line,
                match.index + match[0].length
            )
    );
}

/**
 * VS Code opens URLs in the browser on Ctrl + Click. In env files, replace
 * those links with ones that lead to the usages of the variable.
 */
export class EnvLinkProvider implements vscode.DocumentLinkProvider {
    provideDocumentLinks(
        document: vscode.TextDocument
    ): vscode.DocumentLink[] | undefined {
        if (!isEnvFile(document.uri)) {
            return undefined;
        }
        const links: vscode.DocumentLink[] = [];
        for (const entry of parseEnv(document.getText())) {
            for (let line = entry.line; line <= entry.endLine; line++) {
                for (const range of urlRanges(document, line)) {
                    const args = [
                        document.uri.toString(),
                        entry.key,
                        entry.line,
                        entry.keyStart,
                        document.getText(range),
                    ];
                    const link = new vscode.DocumentLink(
                        range,
                        vscode.Uri.parse(
                            `command:${OPEN_USAGES}?${encodeURIComponent(JSON.stringify(args))}`
                        )
                    );
                    link.tooltip = `Show where ${entry.key} is used`;
                    links.push(link);
                }
            }
        }
        return links;
    }
}

/** Go to the only usage, list several, or open the URL if there are none. */
export async function openUsages(
    index: EnvIndex,
    [file, name, line, column, url]: [string, string, number, number, string]
) {
    if (!index.ready) {
        await index.scan();
    }
    const usages = index.usagesOf(name);
    if (usages.length === 0) {
        await vscode.env.openExternal(vscode.Uri.parse(url));
    } else if (usages.length === 1) {
        await vscode.window.showTextDocument(usages[0].uri, {
            selection: usageRange(usages[0]),
        });
    } else {
        await vscode.commands.executeCommand(
            "editor.action.showReferences",
            vscode.Uri.parse(file),
            new vscode.Position(line, column),
            usages.map((u) => new vscode.Location(u.uri, usageRange(u)))
        );
    }
}

/** Card listing where a variable is defined and used. Never shows values. */
export class EnvHoverProvider implements vscode.HoverProvider {
    constructor(private readonly index: EnvIndex) {}

    provideHover(
        document: vscode.TextDocument,
        position: vscode.Position
    ): vscode.Hover | undefined {
        const target = targetAt(document, position);
        if (!target || !this.index.ready) {
            return undefined;
        }
        const definitions = this.index.definitionsOf(target.name);
        if (!target.isDefinition && definitions.length === 0) {
            return undefined;
        }
        const usages = this.index.usagesOf(target.name);

        const card = new vscode.MarkdownString("", true);
        card.appendMarkdown(
            `$(symbol-variable) **\`${target.name}\`** — ${usageLabel(usages.length)}\n\n`
        );
        if (definitions.length > 0) {
            const links = definitions.map((e) => fileLink(e.uri, e.line));
            card.appendMarkdown(`$(gear) Defined in ${links.join(", ")}\n\n`);
        }
        if (usages.length > 0) {
            card.appendMarkdown("---\n\n");
            appendUsages(card, usages);
        }
        return new vscode.Hover(card, target.range);
    }
}

function appendUsages(
    card: vscode.MarkdownString,
    usages: Located<EnvReference>[]
) {
    let file: string | undefined;
    for (const usage of usages.slice(0, MAX_HOVER_USAGES)) {
        if (usage.uri.toString() !== file) {
            file = usage.uri.toString();
            card.appendMarkdown(`\n\n$(file-code) ${fileLink(usage.uri)}\n\n`);
        }
        // Lines from env files may hold secrets, so only link to them.
        const preview = isEnvFile(usage.uri)
            ? ""
            : ` \`\` ${usage.preview.replace(/`/g, "'")} \`\``;
        card.appendMarkdown(
            `- [Line ${usage.line + 1}](${lineUri(usage.uri, usage.line)})${preview}\n`
        );
    }
    const hidden = usages.length - MAX_HOVER_USAGES;
    if (hidden > 0) {
        card.appendMarkdown(`\n\n…and ${hidden} more`);
    }
}

function lineUri(uri: vscode.Uri, line: number) {
    // Parentheses, as in Next.js route groups, would end a Markdown link.
    return uri
        .with({ fragment: `L${line + 1}` })
        .toString()
        .replace(/\(/g, "%28")
        .replace(/\)/g, "%29");
}

function fileLink(uri: vscode.Uri, line?: number) {
    const path = vscode.workspace.asRelativePath(uri);
    const label = (line === undefined ? path : `${path}:${line + 1}`).replace(
        /[\\[\]*_`$<>]/g,
        "\\$&"
    );
    return `[${label}](${lineUri(uri, line ?? 0)})`;
}

/** Pick a variable, then jump to its usages (or its definition if unused). */
export async function showVariables(index: EnvIndex) {
    await index.scan();

    const items = index.names
        .map((name) => ({ name, usages: index.usagesOf(name) }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, usages }) => ({
            label: `$(${usages.length > 0 ? "symbol-variable" : "warning"}) ${name}`,
            description: usageLabel(usages.length),
            detail: index
                .definitionsOf(name)
                .map((e) => vscode.workspace.asRelativePath(e.uri))
                .join(", "),
            name,
            usages,
        }));
    if (items.length === 0) {
        vscode.window.showInformationMessage(
            "No environment variables found in this workspace."
        );
        return;
    }

    const picked = await vscode.window.showQuickPick(items, {
        placeHolder: "Select an environment variable to see where it is used",
        matchOnDescription: true,
        matchOnDetail: true,
    });
    const definition = picked && index.definitionsOf(picked.name)[0];
    if (!definition) {
        return;
    }

    const range = entryRange(definition);
    await vscode.window.showTextDocument(definition.uri, { selection: range });
    if (picked.usages.length > 0) {
        await vscode.commands.executeCommand(
            "editor.action.showReferences",
            definition.uri,
            range.start,
            picked.usages.map((u) => new vscode.Location(u.uri, usageRange(u)))
        );
    }
}
