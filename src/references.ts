/**
 * Detection of environment variable references in source and config files.
 * Kept free of `vscode` imports so it can be unit tested without an editor.
 *
 * Patterns are deliberately generous: callers only look up names that are
 * defined in an env file, which filters out unrelated matches.
 */

export type EnvReference = {
    name: string;
    line: number;
    start: number;
    end: number;
    /** Trimmed source line, for previews. */
    preview: string;
};

/** `config` files can also reference variables as `$VAR` or `${VAR}`. */
export type SourceKind = "code" | "config";

const CODE_EXTENSIONS = [
    "js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts",
    "vue", "svelte", "astro", "html", "ejs", "prisma",
    "py", "rb", "erb", "rake", "php", "go", "rs",
    "java", "kt", "kts", "scala", "groovy", "gradle", "clj",
    "cs", "fs", "vb", "dart", "swift", "ex", "exs",
    "c", "cc", "cpp", "h", "hpp", "lua", "r", "pl", "pm", "jl",
    "hs", "nim", "cr",
];

const CONFIG_EXTENSIONS = [
    "sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd", "nu",
    "yml", "yaml", "toml", "properties", "conf", "mk", "dockerfile",
];

const CONFIG_FILE_NAMES =
    /^(?:(?:Docker|Container)file(?:\..+)?|(?:GNU)?makefile|justfile|Procfile|Jenkinsfile|package\.json)$/i;

export const SOURCE_FILE_GLOBS = [
    ...[...CODE_EXTENSIONS, ...CONFIG_EXTENSIONS, "R"].map((e) => `*.${e}`),
    "Dockerfile", "Dockerfile.*", "Containerfile", "Containerfile.*",
    "Makefile", "makefile", "GNUmakefile", "justfile", "Justfile",
    "Procfile", "Jenkinsfile", "package.json",
];

export function getSourceKind(fileName: string): SourceKind | undefined {
    if (/\.min\.[cm]?js$/i.test(fileName)) {
        return undefined;
    }
    if (CONFIG_FILE_NAMES.test(fileName)) {
        return "config";
    }
    const extension = getExtension(fileName);
    if (CONFIG_EXTENSIONS.includes(extension)) {
        return "config";
    }
    return CODE_EXTENSIONS.includes(extension) ? "code" : undefined;
}

function getExtension(fileName: string) {
    return /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase() ?? "";
}

// Word lengths are bounded so that minified code cannot cause slow backtracking.
const CODE_PATTERNS = [
    // process.env.X, import.meta.env.X, Bun.env.X, env.X, process.env?.X
    /\benv\s*!?\s*\??\.\s*(?<name>[A-Za-z_]\w*)/dgi,

    // process.env["X"], os.environ["X"], ENV["X"], $_ENV["X"], environment["X"]
    /(?:\b(?:env|environ|environment|dotenv|configuration|getenv\(\))|\$_ENV|\$_SERVER)\s*!?\s*(?:\?\.)?\s*\[\s*(?<q>["'`])(?<name>[^"'`\s]+)\k<q>\s*\]/dgi,

    // Any env-ish function or method: env("X"), getenv("X"), os.Getenv("X"),
    // Deno.env.get("X"), ENV.fetch("X"), env::var("X"), env!("X"),
    // GetEnvironmentVariable("X"), configService.get<string>("X"), config("X")
    /(?:\b\w{0,40}env\w{0,40}(?:\(\))?(?:(?:\??\.|::|->)\w+)?|\b\w{0,40}config\w{0,40}(?:\.|->)get\w*|\bconfig|\bviper\.get\w*)[!?]?\s*(?:<[^<>()]*>)?\s*\(\s*(?<q>["'`])(?<name>[^"'`\s]+)\k<q>/dgi,

    // Calls without parentheses: (System/getenv "X"), lookupEnv "X"
    /\b(?:getenv|lookupenv)\s+"(?<name>[^"\s]+)"/dgi,

    // Perl: $ENV{X}
    /\$ENV\{\s*["']?(?<name>\w+)["']?\s*\}/dg,

    // Spring: @Value("${X:default}")
    /@Value\(\s*"\$\{(?<name>[\w.-]+)/dg,

    // "X" in process.env / os.environ
    /(?<q>["'`])(?<name>[\w.-]+)\k<q>\s+(?:not\s+)?in\s+(?:[\w.]+\.)?(?:env|environ)\b/dg,

    // const { X, Y: y = 1 } = process.env
    /\{(?<list>[^{}]*)\}\s*(?::\s*[\w.<>[\], ]+)?=\s*(?:[\w.]+\.)?env\b(?!\s*[.[(])/dg,

    // import { X } from "$env/static/private" (SvelteKit), "astro:env/server"
    /\bimport\s*\{(?<list>[^{}]*)\}\s*from\s*["'](?:\$env\/static|astro:env)\/\w+["']/dg,
];

const CONFIG_PATTERNS = [
    // ${X}, ${X:-default}, ${#X}
    /(?<![\\$])\$\{[#!]?(?<name>[A-Za-z_][\w.]*)/dg,
    // $X
    /(?<![\\$\w])\$(?<name>[A-Za-z_]\w*)/dg,
    // PowerShell $env:X, ${env:X}
    /\$\{?env:(?<name>[A-Za-z_]\w*)/dgi,
    // Make $(X)
    /(?<!\$)\$\((?<name>[A-Za-z_]\w*)\)/dg,
    // GitHub Actions ${{ secrets.X }}, ${{ vars.X }}
    /\b(?:secrets|vars)\.(?<name>[A-Za-z_]\w*)/dg,
];

// %X% in Windows batch files and Vite HTML templates
const PERCENT_PATTERN = /%(?<name>[A-Za-z_]\w*)%/dg;

// docker compose pass-through: `environment:` list item without a value
const YAML_ITEM_PATTERN = /^[ \t]*-[ \t]+(?<name>[A-Za-z_]\w*)[ \t]*$/dgm;

const HASH_COMMENT_CODE = ["py", "rb", "rake", "ex", "exs", "r", "pl", "pm", "jl", "nim", "cr"];

/**
 * Find every environment variable reference in `text`, in document order.
 * Whole-line comments are ignored.
 */
export function findReferences(
    text: string,
    fileName: string,
    kind: SourceKind
): EnvReference[] {
    const extension = getExtension(fileName);
    const patterns = [...CODE_PATTERNS];
    if (kind === "config") {
        patterns.push(...CONFIG_PATTERNS);
    }
    if (["html", "bat", "cmd"].includes(extension)) {
        patterns.push(PERCENT_PATTERN);
    }
    if (["yml", "yaml"].includes(extension)) {
        patterns.push(YAML_ITEM_PATTERN);
    }

    // Keyed by offset, since several patterns can match the same reference.
    const names = new Map<number, string>();
    for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) {
            const groups = match.indices!.groups!;
            if (groups.name) {
                names.set(groups.name[0], match.groups!.name);
            } else {
                for (const [offset, name] of namesInList(match.groups!.list)) {
                    names.set(groups.list[0] + offset, name);
                }
            }
        }
    }

    if (names.size === 0) {
        return [];
    }

    const comment =
        kind === "config" || HASH_COMMENT_CODE.includes(extension)
            ? /^\s*#/
            : /^\s*\/\//;
    const references: EnvReference[] = [];
    let line = 0;
    let lineStart = 0;
    let lineEnd = endOfLine(text, 0);

    for (const [offset, name] of [...names].sort((a, b) => a[0] - b[0])) {
        while (offset > lineEnd) {
            line++;
            lineStart = lineEnd + 1;
            lineEnd = endOfLine(text, lineStart);
        }
        const lineText = text.slice(lineStart, lineEnd);
        if (comment.test(lineText)) {
            continue;
        }
        const start = offset - lineStart;
        references.push({
            name,
            line,
            start,
            end: start + name.length,
            preview: lineText.trim().slice(0, 100),
        });
    }
    return references;
}

function endOfLine(text: string, from: number) {
    const index = text.indexOf("\n", from);
    return index === -1 ? text.length : index;
}

/** Names bound in a destructuring pattern or import list, with offsets. */
function* namesInList(list: string): Generator<[number, string]> {
    const withoutComments = list.replace(
        /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
        (comment) => " ".repeat(comment.length)
    );
    const item = /(?:^|,)\s*["']?(?<name>[A-Za-z_]\w*)/dg;
    for (const match of withoutComments.matchAll(item)) {
        yield [match.indices!.groups!.name[0], match.groups!.name];
    }
}
