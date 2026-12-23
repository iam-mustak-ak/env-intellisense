# Env Intellisense

See **where every environment variable is used**, right inside your `.env` files, with autocomplete and two-way navigation between env files and code.

![Usage counts next to each variable in a .env file](images/usage.png)

## Features

-   **Usage at a glance.** Each variable gets a label with its number of uses and the files that use it. Unused variables stand out in amber.
-   **Hover card.** Hover a variable in an env file or in code to see where it is defined and every line that uses it. The card never shows values.
-   **Go to definition, both ways.** Ctrl/Cmd + Click anywhere on a variable in an env file, including URL values, to go to its usages, or a reference in code to jump to the env files that define it.
-   **Autocomplete** after `process.env.`, `import.meta.env.`, `os.getenv("`, `ENV["`, `${` and more.
-   **Status bar summary** with the number of variables and unused variables in the open env file. Click it, or run **Env Intellisense: Show Variable Usage**, to browse all variables.
-   **Live updates** as you type, including unsaved changes. Only the changed file is scanned again.

Your files are never modified.

## Supported env files

`.env`, `.env.*`, `.env-*`, `.env_*`, `*.env`, `.envrc`, `.flaskenv`, `.dev.vars`, `.prod.vars`, and `env.example` style names. Add others with `envIntellisense.envFileNames`.

```env
PLAIN=value
spaced = value
lowerCase=value
dotted.key=value
dashed-key=value
export EXPORTED=value
YAML_STYLE: value
PASSED_THROUGH
QUOTED="with # hash"
MULTI_LINE="first line
second line"
EXPANDED="${PLAIN}/path"
```

Flat JSON (`.env.json`), `set KEY=value` and PowerShell `$env:KEY = "value"` lines work too.

## Supported usage patterns

| Language | Examples |
| --- | --- |
| JavaScript, TypeScript, Vue, Svelte, Astro | `process.env.X`, `process.env["X"]`, `const { X } = process.env`, `import.meta.env.X`, `Bun.env.X`, `Deno.env.get("X")`, `env.X`, `env("X")`, `configService.get("X")`, `$env/static/*` imports |
| Python | `os.environ["X"]`, `os.environ.get("X")`, `os.getenv("X")`, `env.str("X")`, `config("X")` |
| PHP | `env('X')`, `getenv('X')`, `$_ENV['X']`, `$_SERVER['X']` |
| Ruby | `ENV["X"]`, `ENV.fetch("X")` |
| Go | `os.Getenv("X")`, `os.LookupEnv("X")`, `viper.GetString("X")` |
| Rust | `env::var("X")`, `env!("X")`, `option_env!("X")` |
| Java, Kotlin, Scala | `System.getenv("X")`, `dotenv["X"]`, `@Value("${X}")`, `sys.env("X")` |
| C#, Dart, Swift, Elixir, C/C++ | `Environment.GetEnvironmentVariable("X")`, `Platform.environment['X']`, `environment["X"]`, `System.fetch_env!("X")`, `getenv("X")` |
| Shell, PowerShell, Batch | `$X`, `${X:-default}`, `$env:X`, `%X%` |
| Docker, Compose, Make, YAML, TOML, GitHub Actions | `${X}`, `$(X)`, `${{ secrets.X }}` |

Clojure, Groovy, Haskell, Lua, Nim, Perl, R and Prisma are covered as well.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `envIntellisense.inlineUsage.enabled` | `true` | Show usage labels in env files |
| `envIntellisense.inlineUsage.maxFiles` | `3` | File names listed per variable; `0` shows only the count |
| `envIntellisense.envFileNames` | `[]` | More file names to treat as env files; `*` is a wildcard |
| `envIntellisense.excludeFolders` | `node_modules`, `dist`, … | Folder names that are not scanned |

Label colors can be changed through `workbench.colorCustomizations`: `envIntellisense.usedForeground`, `usedBackground`, `unusedForeground` and `unusedBackground`.

## Limitations

-   Names built at runtime, such as `process.env[prefix + "_URL"]`, cannot be detected, so those variables may be labelled unused.
-   Usages are matched by name across the workspace. In a monorepo, env files that share a variable name share its usage count.
-   Files over 1 MB and minified scripts are skipped.

## Requirements

Visual Studio Code 1.107 or later.

## Feedback

Report issues and ideas on [GitHub](https://github.com/iam-mustak-ak/env-intellisense/issues).
