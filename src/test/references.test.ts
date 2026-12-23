import * as assert from "assert";
import { fileSummary, usageLabel } from "../format";
import { findReferences, getSourceKind } from "../references";

function find(fileName: string, text: string) {
    const kind = getSourceKind(fileName);
    assert.ok(kind, `${fileName} is not scanned`);
    return findReferences(text, fileName, kind);
}

suite("findReferences", () => {
    // Every snippet refers to FOO exactly once.
    const snippets: [string, string][] = [
        ["a.ts", "process.env.FOO"],
        ["a.ts", "process.env?.FOO"],
        ["a.ts", "process.env.FOO!"],
        ["a.ts", 'process.env["FOO"]'],
        ["a.ts", "process.env?.['FOO']"],
        ["a.ts", "process.env[`FOO`]"],
        ["a.ts", "import.meta.env.FOO"],
        ["a.ts", "Bun.env.FOO"],
        ["a.ts", 'Deno.env.get("FOO")'],
        ["a.ts", "env.FOO"],
        ["a.ts", "c.env.FOO"],
        ["a.ts", "env('FOO')"],
        ["a.ts", "requireEnv('FOO')"],
        ["a.ts", 'this.configService.get<string>("FOO")'],
        ["a.ts", 'config.getOrThrow("FOO")'],
        ["a.ts", 'if ("FOO" in process.env) {}'],
        ["a.ts", "const { FOO } = process.env"],
        ["a.ts", "const {\n  // note\n  FOO: foo = 'x',\n} = process.env;"],
        ["a.ts", "const { FOO }: Env = import.meta.env"],
        ["a.vue", "<script>process.env.FOO</script>"],
        ["a.svelte", 'import { FOO } from "$env/static/private";'],
        ["a.html", "<title>%FOO%</title>"],
        ["a.prisma", 'url = env("FOO")'],
        ["a.py", 'os.environ["FOO"]'],
        ["a.py", "os.environ.get('FOO', 'x')"],
        ["a.py", 'os.getenv("FOO")'],
        ["a.py", 'env.str("FOO")'],
        ["a.py", 'config("FOO", default=1)'],
        ["a.py", 'if "FOO" not in os.environ:'],
        ["a.rb", 'ENV["FOO"]'],
        ["a.rb", "ENV.fetch('FOO')"],
        ["a.php", "$_ENV['FOO']"],
        ["a.php", "$_SERVER['FOO']"],
        ["a.php", "env('FOO', 'x')"],
        ["a.go", 'os.Getenv("FOO")'],
        ["a.go", 'os.LookupEnv("FOO")'],
        ["a.go", 'viper.GetString("FOO")'],
        ["a.rs", 'std::env::var("FOO")'],
        ["a.rs", 'env!("FOO")'],
        ["a.rs", 'option_env!("FOO")'],
        ["A.java", 'System.getenv("FOO")'],
        ["A.java", 'System.getenv().get("FOO")'],
        ["A.java", '@Value("${FOO:x}")'],
        ["a.kt", 'dotenv["FOO"]'],
        ["a.scala", 'sys.env("FOO")'],
        ["a.cs", 'Environment.GetEnvironmentVariable("FOO")'],
        ["a.cs", 'Configuration["FOO"]'],
        ["a.dart", "Platform.environment['FOO']"],
        ["a.dart", "String.fromEnvironment('FOO')"],
        ["a.swift", 'ProcessInfo.processInfo.environment["FOO"]'],
        ["a.ex", 'System.fetch_env!("FOO")'],
        ["a.c", 'getenv("FOO")'],
        ["a.clj", '(System/getenv "FOO")'],
        ["a.pl", "$ENV{FOO}"],
        ["a.sh", 'echo "$FOO"'],
        ["a.sh", "echo ${FOO:-x}"],
        ["a.ps1", "$env:FOO"],
        ["a.bat", "echo %FOO%"],
        ["a.yml", "url: ${FOO}"],
        ["a.yml", "environment:\n  - FOO\n"],
        ["a.yml", "key: ${{ secrets.FOO }}"],
        ["Dockerfile", "RUN echo $FOO"],
        ["Makefile", "\techo $(FOO)"],
    ];
    for (const [file, text] of snippets) {
        test(`${file}: ${text.replace(/\s+/g, " ")}`, () => {
            const found = find(file, text).filter((r) => r.name === "FOO");
            assert.strictEqual(found.length, 1);
            const { line, start, end } = found[0];
            assert.strictEqual(text.split("\n")[line].slice(start, end), "FOO");
        });
    }

    const unrelated: [string, string][] = [
        ["a.ts", "// process.env.FOO"],
        ["a.ts", "`${FOO}`"],
        ["a.ts", "const { FOO } = options"],
        ["a.ts", "const { FOO } = env.nested"],
        ["a.py", "# os.environ['FOO']"],
        ["a.sh", "# $FOO"],
        ["a.yml", "price: $$FOO"],
    ];
    for (const [file, text] of unrelated) {
        test(`ignores ${file}: ${text}`, () => {
            const names = find(file, text).map((r) => r.name);
            assert.ok(!names.includes("FOO"));
        });
    }

    test("finds several references with CRLF line endings", () => {
        const found = find("a.ts", "env.A;\r\n\r\nenv.B + env.C;\r\n");
        assert.deepStrictEqual(
            found.map((r) => [r.name, r.line, r.start]),
            [["A", 0, 4], ["B", 2, 4], ["C", 2, 12]]
        );
    });

    test("stays fast on large single-line files", () => {
        const started = Date.now();
        find("a.js", "a{envX,b(".repeat(100_000));
        find("a.js", "env".repeat(300_000));
        assert.ok(Date.now() - started < 3000);
    });
});

suite("usage summary", () => {
    test("labels", () => {
        assert.deepStrictEqual([0, 1, 2].map(usageLabel), ["unused", "1 use", "2 uses"]);
    });
    test("shortens, disambiguates and limits files", () => {
        const files = ["src/a/index.ts", "src/a/index.ts", "src/b/index.ts", "src/c.ts"];
        assert.strictEqual(fileSummary(files, 2), "a/index.ts  ·  b/index.ts  +1 more");
        assert.strictEqual(fileSummary(files, 0), "");
    });
});
