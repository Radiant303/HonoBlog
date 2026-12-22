# Code and comment style guide

English | [中文](code-style-guide.zh.md)

This guide helps reviewers quickly understand code changes and assess their correctness. It covers code readability, naming, code expressions, formatting, and comments. Each project decides its architecture, implementation strategy, testing, and workflows.

## 1. Principles

- When requirements conflict, follow the user's explicit instructions for the current task first, then established project conventions, then this guide.
- Review only new or changed content. Avoid reformatting entire files for consistency.
- Preserve the syntax of code, commands, paths, URLs, identifiers, and tool directives.
- When editing only comments, leave executable behavior unchanged.

## 2. Code readability principles

- Prioritize reducing the mental effort it takes to understand the code.
- Use simple solutions for simple problems.
- Do not judge simplicity by line count.
- Keep the core business logic together so readers can follow it from top to bottom.
- Keep the steps within a function at roughly the same level of abstraction.
- Use the main function to express the business flow. Extract complex implementation details into separate functions.
- Avoid unnecessary function calls and jumps between files.
- Avoid excessive abstraction, encapsulation, and design complexity.
- Add extension points only when current requirements call for them.
- Allow a little duplication if removing it would require a complex abstraction.
- Use concise variable and function names that accurately convey their business meaning.
- If readers have to mentally trace the code to understand its purpose, first try renaming variables, expressing the algorithm more clearly, or extracting a function.
- Use comments to explain why you chose an approach.
- Keep necessary error handling and safety checks.
- When several implementations are correct, prefer the easiest one to understand.

## 3. Naming

### 3.1 Choosing words

- Readers should understand a name's purpose from its use without inspecting the implementation. When brevity and readability conflict, favor readability.
- Use familiar English words in full. Avoid obscure terms, invented abbreviations, and unnecessary jargon.
- For functions and methods, prefer a verb followed by its object. For a method that hashes content, `calculateContentHash()` is clearer than `digest()`.
- Name variables for the data they hold. A boolean name should state the condition that makes it true. For example, `hasOutdatedRecords` indicates that at least one record is out of date.

### 3.2 Naming conventions

Follow the project's existing conventions. Where the project has none, choose a style such as `snake_case`, `camelCase`, or `PascalCase` according to the language, identifier type, and visibility.

| Language | Local variable example | Function or method example |
| --- | --- | --- |
| Python and Rust | `content_hash` | `calculate_content_hash()` |
| Java, Kotlin, JavaScript, and TypeScript | `contentHash` | `calculateContentHash()` |
| C# | `contentHash` | `CalculateContentHash()` |
| Go | `contentHash` | `calculateContentHash()` when unexported, `CalculateContentHash()` when exported |

- Follow language conventions for classes, structs, interfaces, enums, and constants. For example, Python uses `PascalCase` for classes and `SCREAMING_SNAKE_CASE` for constants.
- Preserve fixed field names in third-party interfaces. Map them to local names with serialization aliases, annotations, or adapters.

## 4. Code expressions

- Prefer ordinary loops and clear branches. Avoid clever shorthand, nested expressions, complex call chains, and unnecessary type aliases.
- Use idiomatic nullable types such as Python's `X | None` and TypeScript's `X | null`. Avoid layers of wrappers.
- Preserve language and framework requirements for validation, serialization, asynchronous calls, and documentation generation.
- Prefer direct, affirmative expressions. Avoid unnecessary double negatives and implicit conversions.

## 5. Formatting

- Follow existing formatters, static checks, indentation, line endings, import order, and line length conventions. Keep the current toolchain unless asked to change it.
- Match nearby code when making local edits. Keep the style consistent within each block or expression.

## 6. Comments and docstrings

`CMT-001` Use the language the user specifies for this task. Otherwise, follow the project's language convention. If neither specifies a language, use Chinese in Chinese-language projects.

`CMT-002` Chinese prose in comments and docstrings must follow the wording and typography rules in the [technical writing guide](document-style-guide.md). Preserve project syntax for parameter names, types, defaults, and exception names.

`CMT-003` Keep comments brief and precise. Explain constraints, trade-offs, or consequences that reviewers cannot easily infer from the code.

`CMT-004` Field descriptions in data models should cover purpose, defaults, and constraints. Service documentation should describe parameters, return values, and exceptions.

`CMT-005` Preserve accurate parameter descriptions when refactoring. When behavior changes, update all affected comments and docstrings in the same change.

`CMT-006` Use valid syntax for the language and documentation tools. Preserve the syntax required by generators, formatters, and type checkers when adjusting typography.

`CMT-007` Avoid comments that merely describe obvious code. Remove obsolete explanations.

`CMT-008` When the flow is hard to scan, first improve names, simplify branches, or split functions by responsibility. Add a comment next to the relevant code only if reviewers still need context to judge correctness.

## 7. Final review

- Can reviewers quickly identify the main flow and key conditions from the code?
- What information relevant to the review would be lost if an internal comment were removed?
- Does the change follow the code and comment conventions? Is exempt content intact?
- For comment-only edits, is executable behavior unchanged?
