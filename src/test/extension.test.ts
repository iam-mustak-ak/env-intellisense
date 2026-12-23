import * as assert from "assert";
import * as vscode from "vscode";
import type { EnvIndex } from "../envIndex";

suite("Extension", () => {
    let index: EnvIndex;
    const root = () => vscode.workspace.workspaceFolders![0].uri;
    const file = (path: string) => vscode.Uri.joinPath(root(), path);

    suiteSetup(async () => {
        const extension = vscode.extensions.getExtension<EnvIndex>(
            "MustakAhmedKhan.env-intellisense-prime"
        )!;
        index = await extension.activate();
        await index.scan();
    });

    const usageFiles = (name: string) =>
        index.usagesOf(name).map((u) => vscode.workspace.asRelativePath(u.uri));

    test("indexes definitions and usages", () => {
        assert.deepStrictEqual(usageFiles("DATABASE_URL"), [
            "api/main.py",
            "docker-compose.yml",
            "src/db/index.ts",
            "src/db/index.ts",
        ]);
        assert.deepStrictEqual(usageFiles("APP_NAME"), [".env"]);
        assert.strictEqual(index.definitionsOf("DATABASE_URL").length, 2);
        assert.strictEqual(index.definitionsOf("NOT_A_VARIABLE").length, 0);
    });

    test("ignores comments and excluded folders", () => {
        assert.deepStrictEqual(usageFiles("legacyToken"), []);
    });

    async function definitions(path: string, line: number, column: number) {
        const links = await vscode.commands.executeCommand<
            (vscode.LocationLink | vscode.Location)[]
        >("vscode.executeDefinitionProvider", file(path), new vscode.Position(line, column));
        return links.map((link) =>
            vscode.workspace.asRelativePath("targetUri" in link ? link.targetUri : link.uri)
        );
    }

    test("navigates in both directions", async () => {
        await vscode.workspace.openTextDocument(file(".env"));
        await vscode.workspace.openTextDocument(file("api/main.py"));
        assert.strictEqual((await definitions(".env", 1, 3)).length, 4);
        assert.deepStrictEqual(await definitions("api/main.py", 2, 20), [".env", "staging.env"]);
    });

    test("the whole assignment leads to the usages", async () => {
        // Value of DATABASE_URL, last line of PRIVATE_KEY, ${APP_NAME}
        assert.strictEqual((await definitions(".env", 1, 30)).length, 4);
        assert.deepStrictEqual(await definitions(".env", 7, 3), ["src/auth/index.ts"]);
        assert.deepStrictEqual(await definitions(".env", 9, 20), [".env"]);
    });

    test("URLs in env files lead to the usages, not the browser", async () => {
        const uri = file(".env");
        const links = await vscode.commands.executeCommand<vscode.DocumentLink[]>(
            "vscode.executeLinkProvider", uri
        );
        const link = links.find((l) => l.range.start.line === 4)!;
        assert.strictEqual(link.target?.scheme, "command");
        assert.deepStrictEqual(await definitions(".env", 4, 15), []);

        const [command, args] = [link.target!.path, JSON.parse(link.target!.query)];
        await vscode.commands.executeCommand(command, ...args);
        const editor = vscode.window.activeTextEditor!;
        assert.strictEqual(
            vscode.workspace.asRelativePath(editor.document.uri),
            "src/auth/index.ts"
        );
        assert.strictEqual(editor.document.getText(editor.selection), "API_URL");
    });

    test("completes variable names", async () => {
        await vscode.workspace.openTextDocument(file("src/app.ts"));
        const list = await vscode.commands.executeCommand<vscode.CompletionList>(
            "vscode.executeCompletionItemProvider", file("src/app.ts"), new vscode.Position(1, 30)
        );
        const labels = list.items.map((item) => item.label);
        assert.ok(labels.includes("DATABASE_URL"));
        assert.ok(!labels.includes("redis.host"));
    });

    test("hover lists usages without revealing values", async () => {
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            "vscode.executeHoverProvider", file(".env"), new vscode.Position(2, 10)
        );
        const text = hovers
            .flatMap((h) => h.contents)
            .map((c) => (typeof c === "string" ? c : c.value))
            .join("\n");
        assert.match(text, /JWT_SECRET/);
        assert.match(text, /auth\/index\.ts/);
        assert.doesNotMatch(text, /not-a-real-secret/);
    });

    test("tracks unsaved edits", async () => {
        const document = await vscode.workspace.openTextDocument(file("src/db/index.ts"));
        const changed = new Promise<void>((resolve) => {
            const listener = index.onDidChange(() => {
                listener.dispose();
                resolve();
            });
        });
        const edit = new vscode.WorkspaceEdit();
        edit.insert(document.uri, new vscode.Position(0, 0), "process.env.legacyToken;\n");
        await vscode.workspace.applyEdit(edit);
        await changed;
        assert.deepStrictEqual(usageFiles("legacyToken"), ["src/db/index.ts"]);
        await vscode.window.showTextDocument(document);
        await vscode.commands.executeCommand("workbench.action.files.revert");
    });
});
