import * as assert from "assert";
import { isEnvFileName, parseEnv } from "../envParser";

const keys = (text: string) => parseEnv(text).map((entry) => entry.key);

suite("parseEnv", () => {
    const formats: [string, string, string[]][] = [
        ["plain", "FOO=bar", ["FOO"]],
        ["empty value", "FOO=", ["FOO"]],
        ["lowercase and mixed case", "foo=1\nfooBar=2", ["foo", "fooBar"]],
        ["dots and dashes", "db.host=1\nmy-key=2", ["db.host", "my-key"]],
        ["spaces around =", "  FOO = bar", ["FOO"]],
        ["export", "export FOO=bar", ["FOO"]],
        ["declare -x", 'declare -x FOO="bar"', ["FOO"]],
        ["Windows set", "set FOO=bar", ["FOO"]],
        ["PowerShell", '$env:FOO = "bar"', ["FOO"]],
        ["append", "FOO+=bar", ["FOO"]],
        ["YAML style", "FOO: bar", ["FOO"]],
        ["JSON", '{\n  "FOO": "a",\n  "BAR":"b"\n}', ["FOO", "BAR"]],
        ["nested JSON", '{\n "dev": {\n "FOO": "a"\n }\n}', ["FOO"]],
        ["bare keys", "FOO\nexport bar", ["FOO", "bar"]],
        ["CRLF", "FOO=1\r\nBAR=2\r\n", ["FOO", "BAR"]],
        ["BOM", "\uFEFFFOO=1", ["FOO"]],
        ["comments", "# FOO=1\n  # BAR=2\nBAZ=3 # note", ["BAZ"]],
        ["hash in quotes", 'FOO="a # b"\nBAR=1', ["FOO", "BAR"]],
        ["INI sections", "[prod]\nFOO=1", ["FOO"]],
        ["URLs in values", "FOO=http://a.b/?c=d", ["FOO"]],
        ["other text", "just some text\nhttp://a.b", []],
    ];
    for (const [name, text, expected] of formats) {
        test(name, () => assert.deepStrictEqual(keys(text), expected));
    }

    for (const quote of ['"', "'", "`", '"""']) {
        test(`multi-line value in ${quote}`, () => {
            const entries = parseEnv(
                `FOO=${quote}one\nNOT=a\nthree${quote} # end\nBAR=1`
            );
            assert.deepStrictEqual(
                entries.map((e) => [e.key, e.line, e.endLine]),
                [["FOO", 0, 2], ["BAR", 3, 3]]
            );
        });
    }

    test("an unclosed quote does not hide later variables", () => {
        assert.deepStrictEqual(keys('A="oops\nB="x"\nC=1'), ["A", "B", "C"]);
        assert.deepStrictEqual(keys("A=it's\nB='oops\nC=1"), ["A", "B", "C"]);
    });

    test("escaped quotes", () => {
        assert.deepStrictEqual(keys('A="a\\"\nB=no"\nC=1'), ["A", "C"]);
    });

    test("reports the key position", () => {
        const [entry] = parseEnv("  export FOO=1");
        assert.deepStrictEqual([entry.keyStart, entry.keyEnd], [9, 12]);
    });
});

suite("isEnvFileName", () => {
    for (const name of [
        ".env", ".env.local", ".env.production.local", ".env.example",
        ".env-dev", ".env_test", "prod.env", ".envrc", ".flaskenv",
        ".dev.vars", "env.example", ".env.json", ".env.yaml",
    ]) {
        test(`accepts ${name}`, () => assert.ok(isEnvFileName(name)));
    }
    for (const name of [
        "env.ts", ".env.d.ts", ".env.js", "environment", "env.d.ts",
        ".environment", "config.json",
    ]) {
        test(`rejects ${name}`, () => assert.ok(!isEnvFileName(name)));
    }
    test("accepts configured names", () => {
        assert.ok(isEnvFileName("settings.dev.conf", ["settings.*.conf"]));
        assert.ok(!isEnvFileName("settingsXdev.conf", ["settings.*.conf"]));
    });
});
