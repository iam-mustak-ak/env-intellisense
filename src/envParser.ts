/**
 * Parsing of env files. Kept free of `vscode` imports so it can be unit tested
 * without an editor.
 */

export type EnvEntry = {
    key: string;
    /** Zero-based line the key is on. */
    line: number;
    keyStart: number;
    keyEnd: number;
    /** Last line of the value; differs from `line` for multi-line values. */
    endLine: number;
};

// Files such as `.env.d.ts` or `.env.js` are source code, not env files.
const SOURCE_SUFFIX = /\.(?:[cm]?[jt]sx?|py|rb|php|go|rs|md|sh|ps1)$/i;

const ENV_FILE_NAMES = [
    /^\.env(?:[._-].+)?$/i, // .env, .env.local, .env-prod, .env_test
    /^.+\.env$/i, // production.env
    /^\.envrc(?:\..+)?$/i, // direnv
    /^\.flaskenv$/i, // Flask
    /^\.(?:dev|prod)\.vars(?:\..+)?$/i, // Cloudflare Workers
    /^env\.(?:example|sample|template|dist|defaults?|local|dev|development|prod|production|staging|test)$/i,
];

/** Globs that cover every name accepted by `isEnvFileName`. */
export const ENV_FILE_GLOBS = [
    ".env",
    ".env.*",
    ".env-*",
    ".env_*",
    "*.env",
    ".envrc",
    ".envrc.*",
    ".flaskenv",
    ".dev.vars",
    ".dev.vars.*",
    ".prod.vars",
    ".prod.vars.*",
    "env.*",
];

/**
 * @param extraNames user-configured file names, where `*` is a wildcard
 */
export function isEnvFileName(
    name: string,
    extraNames: readonly string[] = []
): boolean {
    if (extraNames.some((pattern) => wildcardToRegExp(pattern).test(name))) {
        return true;
    }
    return (
        !SOURCE_SUFFIX.test(name) &&
        ENV_FILE_NAMES.some((pattern) => pattern.test(name))
    );
}

function wildcardToRegExp(pattern: string): RegExp {
    const source = pattern
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
    return new RegExp(`^${source}$`, "i");
}

// Optional shell keyword: `export`, `set`, `declare -x`, `$env:` (PowerShell)
const PREFIX = String.raw`^(\uFEFF?\s*(?:(?:export|set|declare\s+-x|typeset\s+-x)\s+|\$env:)?)`;

const ASSIGNMENTS = [
    // KEY=value, KEY = value, KEY+=value, "KEY"=value
    new RegExp(PREFIX + String.raw`(["']?)(\w[\w.-]*)\2\s*\+?=`, "i"),
    // KEY: value, "KEY": "value"
    new RegExp(PREFIX + String.raw`(["']?)(\w[\w.-]*)\2\s*:(?=\s|$)(?!\s*[{[]\s*$)`, "i"),
    // "KEY":"value" (compact JSON)
    new RegExp(PREFIX + String.raw`(["'])(\w[\w.-]*)\2\s*:(?=["'\d])`, "i"),
];

// `export KEY`, or a lone `KEY` that is passed through (docker --env-file)
const BARE_KEYS = [
    /^(\s*export\s+)()([A-Za-z_]\w*)\s*(?:#.*)?$/,
    /^(\uFEFF?\s*)()([A-Z_][A-Z0-9_]*)\s*(?:#.*)?$/,
];

export function parseEnv(text: string): EnvEntry[] {
    const lines = text.split(/\r\n|\r|\n/);
    const entries: EnvEntry[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\uFEFF?\s*(?:#|\/\/|;|$)/.test(line)) {
            continue;
        }

        const assignment = firstMatch(ASSIGNMENTS, line);
        const match = assignment ?? firstMatch(BARE_KEYS, line);
        if (!match) {
            continue;
        }

        const [, prefix, quote, key] = match;
        const keyStart = prefix.length + quote.length;
        const endLine = assignment
            ? findValueEnd(lines, i, assignment[0].length)
            : i;

        entries.push({
            key,
            line: i,
            keyStart,
            keyEnd: keyStart + key.length,
            endLine,
        });
        i = endLine;
    }

    return entries;
}

function firstMatch(patterns: RegExp[], line: string) {
    for (const pattern of patterns) {
        const match = pattern.exec(line);
        if (match) {
            return match;
        }
    }
    return undefined;
}

/**
 * Find the line on which a (possibly quoted, multi-line) value ends.
 * A quote that is never properly closed is treated as part of a one-line
 * value, so a typo does not hide every variable below it.
 */
function findValueEnd(lines: string[], start: number, valueColumn: number) {
    const value = lines[start].slice(valueColumn).trimStart();
    const quote = /^(?:"""|'''|["'`])/.exec(value)?.[0];
    if (!quote) {
        return start;
    }

    let rest = value.slice(quote.length);
    for (let i = start; ; rest = lines[i]) {
        const close = findUnescaped(rest, quote);
        if (close !== -1) {
            const tail = rest.slice(close + quote.length);
            return /^\s*[,;]?\s*(?:#.*)?$/.test(tail) ? i : start;
        }
        if (++i >= lines.length) {
            return start;
        }
    }
}

function findUnescaped(text: string, quote: string) {
    for (let i = 0; i < text.length; i++) {
        if (text[i] === "\\") {
            i++;
        } else if (text.startsWith(quote, i)) {
            return i;
        }
    }
    return -1;
}
