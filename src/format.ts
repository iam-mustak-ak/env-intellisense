/** Text shown in the inline usage summary. Free of `vscode` imports. */

export function usageLabel(count: number) {
    return count === 0 ? "unused" : `${count} ${count === 1 ? "use" : "uses"}`;
}

/**
 * Compact list of files: base names where they are unambiguous, with the
 * parent folder added where they are not (`auth/index.ts`, `db/index.ts`).
 */
export function fileSummary(paths: readonly string[], maxFiles: number) {
    const unique = [...new Set(paths)];
    if (maxFiles <= 0 || unique.length === 0) {
        return "";
    }
    const short = (path: string, parts: number) =>
        path.split("/").slice(-parts).join("/");
    const shown = unique.slice(0, maxFiles).map((path) => {
        const name = short(path, 1);
        const ambiguous =
            unique.filter((other) => short(other, 1) === name).length > 1;
        return ambiguous ? short(path, 2) : name;
    });
    const hidden = unique.length - shown.length;
    return shown.join("  ·  ") + (hidden > 0 ? `  +${hidden} more` : "");
}
