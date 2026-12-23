import * as vscode from "vscode";
import { getConfig } from "./config";
import {
    ENV_FILE_GLOBS,
    EnvEntry,
    isEnvFileName,
    parseEnv,
} from "./envParser";
import {
    EnvReference,
    findReferences,
    getSourceKind,
    SOURCE_FILE_GLOBS,
} from "./references";

export type Located<T> = T & { uri: vscode.Uri };

const MAX_FILE_SIZE = 1024 * 1024;
const READ_CONCURRENCY = 32;

function baseName(uri: vscode.Uri) {
    return uri.path.slice(uri.path.lastIndexOf("/") + 1);
}

export function isEnvFile(uri: vscode.Uri) {
    return isEnvFileName(baseName(uri), getConfig().envFileNames);
}

/** References in a document, including `${VAR}` expansion inside env files. */
export function referencesIn(uri: vscode.Uri, text: string): EnvReference[] {
    const kind = isEnvFile(uri) ? "config" : getSourceKind(baseName(uri));
    return kind ? findReferences(text, baseName(uri), kind) : [];
}

/**
 * Workspace index of variable definitions and references. Files are indexed
 * independently, so a change only re-reads the file that changed.
 */
export class EnvIndex implements vscode.Disposable {
    private readonly entriesByFile = new Map<string, EnvEntry[]>();
    private readonly referencesByFile = new Map<string, EnvReference[]>();
    private definitions = new Map<string, Located<EnvEntry>[]>();
    private usages = new Map<string, Located<EnvReference>[]>();

    private readonly changeEmitter = new vscode.EventEmitter<void>();
    readonly onDidChange = this.changeEmitter.event;

    private readonly pending = new Map<string, vscode.Uri>();
    private updateTimer: NodeJS.Timeout | undefined;
    private scanning: Promise<void> | undefined;
    private rescanRequested = false;

    /** False until the first workspace scan has finished. */
    ready = false;

    get names() {
        return [...this.definitions.keys()];
    }

    definitionsOf(name: string) {
        return this.definitions.get(name) ?? [];
    }

    usagesOf(name: string) {
        return this.usages.get(name) ?? [];
    }

    /** Index the whole workspace. Overlapping calls share one follow-up scan. */
    scan(): Promise<void> {
        if (this.scanning) {
            this.rescanRequested = true;
            return this.scanning;
        }
        this.scanning = (async () => {
            try {
                do {
                    this.rescanRequested = false;
                    await this.scanOnce();
                } while (this.rescanRequested);
            } finally {
                this.scanning = undefined;
            }
        })();
        return this.scanning;
    }

    private async scanOnce() {
        const known = new Set([
            ...this.entriesByFile.keys(),
            ...this.referencesByFile.keys(),
        ]);

        const { envFileNames, excludeFolders } = getConfig();
        const globs = [
            ...new Set([...ENV_FILE_GLOBS, ...SOURCE_FILE_GLOBS, ...envFileNames]),
        ];
        const files = await vscode.workspace.findFiles(
            `**/{${globs.join(",")}}`,
            excludeFolders.length > 0
                ? `**/{${excludeFolders.join(",")}}/**`
                : undefined
        );

        const queue = files.filter((uri) => this.isIndexable(uri));
        for (const uri of queue) {
            known.delete(uri.toString());
        }

        let next = 0;
        await Promise.all(
            Array.from({ length: READ_CONCURRENCY }, async () => {
                while (next < queue.length) {
                    await this.indexFile(queue[next++]);
                }
            })
        );

        for (const key of known) {
            this.forget(key);
        }
        this.ready = true;
        this.rebuild();
    }

    /** Re-index a single file shortly after it changed. */
    queueUpdate(uri: vscode.Uri) {
        if (!this.isIndexable(uri)) {
            return;
        }
        this.pending.set(uri.toString(), uri);
        clearTimeout(this.updateTimer);
        this.updateTimer = setTimeout(async () => {
            const uris = [...this.pending.values()];
            this.pending.clear();
            await Promise.all(uris.map((changed) => this.indexFile(changed)));
            this.rebuild();
        }, 300);
    }

    /** Drop a deleted file, or everything below a deleted folder. */
    remove(uri: vscode.Uri) {
        const key = uri.toString();
        let removed = false;
        for (const known of [
            ...this.entriesByFile.keys(),
            ...this.referencesByFile.keys(),
        ]) {
            if (known === key || known.startsWith(`${key}/`)) {
                this.forget(known);
                removed = true;
            }
        }
        if (removed) {
            this.rebuild();
        }
    }

    private isIndexable(uri: vscode.Uri) {
        if (!vscode.workspace.getWorkspaceFolder(uri)) {
            return false;
        }
        if (!isEnvFile(uri) && !getSourceKind(baseName(uri))) {
            return false;
        }
        const folders = vscode.workspace
            .asRelativePath(uri, false)
            .split("/")
            .slice(0, -1);
        const { excludeFolders } = getConfig();
        return !folders.some((folder) => excludeFolders.includes(folder));
    }

    private async indexFile(uri: vscode.Uri) {
        const key = uri.toString();
        const text = await readText(uri);
        this.forget(key);
        if (text === undefined) {
            return;
        }
        if (isEnvFile(uri)) {
            this.entriesByFile.set(key, parseEnv(text));
        }
        const references = referencesIn(uri, text);
        if (references.length > 0) {
            this.referencesByFile.set(key, references);
        }
    }

    private forget(key: string) {
        this.entriesByFile.delete(key);
        this.referencesByFile.delete(key);
    }

    private rebuild() {
        this.definitions = groupByName(this.entriesByFile, (e) => e.key);
        this.usages = groupByName(this.referencesByFile, (r) => r.name);
        this.changeEmitter.fire();
    }

    dispose() {
        clearTimeout(this.updateTimer);
        this.changeEmitter.dispose();
    }
}

function groupByName<T>(files: Map<string, T[]>, nameOf: (item: T) => string) {
    const groups = new Map<string, Located<T>[]>();
    for (const file of [...files.keys()].sort()) {
        const uri = vscode.Uri.parse(file);
        for (const item of files.get(file)!) {
            const name = nameOf(item);
            const group = groups.get(name);
            if (group) {
                group.push({ ...item, uri });
            } else {
                groups.set(name, [{ ...item, uri }]);
            }
        }
    }
    return groups;
}

/** Current text of a file, preferring unsaved editor contents. */
async function readText(uri: vscode.Uri): Promise<string | undefined> {
    const key = uri.toString();
    const open = vscode.workspace.textDocuments.find(
        (document) => !document.isClosed && document.uri.toString() === key
    );
    if (open) {
        return open.getText();
    }
    try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        return bytes.byteLength > MAX_FILE_SIZE
            ? undefined
            : new TextDecoder("utf-8").decode(bytes); // also strips a BOM
    } catch {
        return undefined; // deleted or unreadable
    }
}
