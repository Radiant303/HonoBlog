# Code and comment style guide

English | [中文](code-style-guide.zh.md)

Help the code owner (Owner) verify changes. The project sets architecture, implementation strategy, testing, and workflow.

## 1. Principles

**MUST** means required, **MUST NOT** prohibited. **SHOULD** and **SHOULD NOT** mean follow or avoid by default unless justified. **MAY** means optional. Keep IDs stable. Never reuse retired IDs.

`CODE-001` In conflicts, you MUST follow the user's explicit task instructions first, then project conventions, then this guide.

`READ-001` Given correct, safe solutions meeting project constraints, you MUST prioritize reducing the Owner’s reading and review effort. Resolve competing readability advice in favor of directly verifiable business conditions and outcomes.

`CODE-002` Style checks MUST cover only new or changed content. Correctness checks SHOULD include relevant callers, implementations, and docs as needed.

`CODE-003` You MUST preserve syntax in code, commands, paths, URLs, identifiers, and tool directives.

`CODE-004` Comment-only edits MUST NOT change behavior.

`CODE-005` For local requirements, edits SHOULD stay local. Changes SHOULD NOT include unrelated refactoring, renames, file moves, or whole-file formatting.

## 2. Readability

`READ-002` Simple problems SHOULD have simple solutions.

`READ-003` You SHOULD NOT measure simplicity by line count.

`READ-004` Core logic SHOULD read continuously from top to bottom.

`READ-005` Steps in one function SHOULD share an abstraction level unless that breaks up a simple flow.

`READ-006` A business function SHOULD show the main steps. Extract details that obscure them. Keep simple shipping logic inline for checkout alone. Consider sharing `calculate_shipping()` when preview uses it too.

`READ-007` You SHOULD avoid needless calls and jumps between files. When organizing or splitting files, follow the project's directory conventions. Files that developers often read or change together SHOULD share a directory or live in nearby subdirectories.

`READ-008` Abstractions SHOULD clarify behavior or keep shared rules consistent. Rename or reconsider helpers whose purpose requires reading their bodies.

`READ-009` You SHOULD NOT add speculative extension points.

`READ-010` You MAY keep minor duplication to avoid complex abstractions. Two sums using `item.price` and `item.weight` are clearer than a helper using `getattr(item, field)`.

`READ-011` Variable and function names SHOULD preserve business meaning even when shortened.

`READ-012` If intent requires mental tracing, you SHOULD first improve names, clarify the algorithm, or extract a function.

`READ-013` Comments SHOULD explain why.

`READ-014` You MUST retain necessary error handling and safety checks.

`READ-015` You SHOULD trace the same business case through each correct solution. Prefer fewer deductions, less state to remember, and fewer jumps between definitions.

`READ-016` Locals SHOULD appear near first use and retain one meaning.

`READ-017` Call sites SHOULD reveal writes, state changes, and external calls.

`READ-018` Failure paths SHOULD show prior effects, whether execution continues, and the resulting state.

Here the carrier returns `False` on rejection and the batch status stays unchanged.

```python
accepted = carrier.submit_orders(batch.orders)
if accepted:
    batch.mark_submitted()
```

## 3. Naming

`NAME-001` Names SHOULD explain purpose at the point of use. Clarity takes precedence over brevity. Together, the directory and file names SHOULD reveal the file's responsibility. For example, the checkout page's shipping calculation is easier to find in `checkout/shipping-fee.ts` than in `checkout/utils.ts`.

`NAME-002` You SHOULD use familiar English words in full. Avoid obscure terms, invented abbreviations, and needless jargon.

`NAME-003` Calls SHOULD make the action and object clear, e.g. `cancel_order(order)` or `order.cancel()`.

`NAME-004` Variable names SHOULD describe their data. Boolean names SHOULD state when they are true. Prefer `has_enough_stock` to `stock_check`.

`NAME-005` Names MUST follow project conventions. Otherwise they SHOULD reflect language, identifier type, and visibility.

`NAME-006` Classes, structs, interfaces, enums, and constants SHOULD follow language conventions.

`NAME-007` You MUST preserve fixed third-party field names. Map them to local names via aliases, annotations, or adapters.

## 4. Expressions

`EXPR-001` You SHOULD express intent directly. Use idioms for sums, loops for per-item checks or early exits. Avoid deep nesting, complex chains, and needless type aliases.

`EXPR-002` You SHOULD use idiomatic nullable types without layered wrappers.

`EXPR-003` You MUST preserve language and framework requirements for validation, serialization, async calls, and doc generation.

`EXPR-004` Conditions SHOULD mirror business rules. Avoid needless implicit conversions. Given an equivalent positive form like `is_available`, you MUST NOT negate a negative name as in `not is_not_available`.

`EXPR-005` You MAY return early for invalid input or exceptional cases. You SHOULD NOT invert the main rule just to exit early. For a full refund on paid, unshipped orders, state eligibility directly.

```python
def calculate_refund(order):
    if order.is_paid and not order.has_shipped:
        return order.total
    return 0
```

`EXPR-006` You MUST NOT hardcode business data, environment settings, account IDs, secrets, or deployment paths in business logic. Prefer existing data sources and configuration. `SPECIAL_CUSTOMER_ID = 10086` still hardcodes a customer.

`EXPR-007` Business decisions MUST follow explicit requirements. You MUST NOT hardcode inputs, outputs, or branches just to pass a test, match a sample, or handle one case.

`EXPR-008` Nonobvious fixed values SHOULD use descriptive constants or enums. Reuse existing definitions first. You MAY use clear literals (like zero in `quantity <= 0`), mathematical constants, and protocol-defined values directly. Tests may include synthetic data.

`EXPR-009` If required rules, configuration, or data are missing, identify the gap. You MUST NOT invent defaults, return values, or fallback behavior.

`EXPR-010` If any other approach meets the requirements and project constraints, you MUST NOT use a regular expression. First consider direct comparisons, string methods, set membership, separate checks, or an existing parser.

For example, use `url.startsWith('https://')` to check a literal prefix and `allowedRegions.has(region)` to check whether a region is allowed.

`EXPR-011` When using a regular expression, the author MUST identify the specific requirement that alternatives cannot meet and encapsulate the pattern in a constant or function named for its business purpose. Brevity or convenience alone is insufficient.

`EXPR-012` Treat a regular expression as complex if reviewers must trace it piece by piece to tell what matches. For complex patterns, the author MUST explain the criteria in business terms, give examples of matches and nonmatches, and write unit tests covering boundaries and likely false positives.

Assume the validation API accepts only regular expressions. An order ID consists of two uppercase English letters followed by six digits.

```javascript
import assert from 'node:assert/strict';

const ORDER_ID_PATTERN = /^[A-Z]{2}\d{6}$/;

assert.match('AB123456', ORDER_ID_PATTERN);
assert.doesNotMatch('ab123456', ORDER_ID_PATTERN);
assert.doesNotMatch('AB12345', ORDER_ID_PATTERN);
assert.doesNotMatch('AB1234567', ORDER_ID_PATTERN);
```

`EXPR-013` You MUST NOT encode complex business logic in a single regular expression. Check independent conditions separately. For example, if the first two letters identify a region, validate the order ID format first, then check whether the region is allowed.

`EXPR-014` For common formats such as email addresses, mobile phone numbers, national ID numbers, dates, URLs, and IP addresses, you MUST give priority to validators from the standard library, the framework, or established libraries the project already uses. When an existing tool meets the requirements, you MUST NOT write your own regular expression or reimplement the validation logic. You SHOULD check additional business rules separately.

## 5. Formatting

`FMT-001` You MUST follow project formatters, static checks, indentation, line endings, import order, and line limits. You MUST NOT add or replace tools unless asked.

`FMT-002` Edits SHOULD match nearby code. Keep each block and expression consistent.

## 6. Comments and docstrings

`CMT-001` You MUST use the requested language. Otherwise you MUST follow project conventions. With neither, Chinese projects MUST use Chinese.

`CMT-002` Chinese prose MUST follow the applicable [writing rules](document-style-guide.md). Preserve syntax for parameter names, types, defaults, and exceptions.

`CMT-003` Comments SHOULD briefly and precisely explain nonobvious constraints, trade-offs, or consequences.

For `BATCH_SIZE = 50`, prefer “每批超过 50 笔时，物流接口会拒绝整批订单。” to “每批 50 笔。”

`CMT-004` Field descriptions SHOULD explain nonobvious purpose, defaults, and limits. Service docs SHOULD explain parameters, results, and exception triggers. Include what callers need when reading docs alone.

`CMT-005` Refactors MUST preserve accurate parameter descriptions. When behavior changes, you MUST update affected comments and docstrings in the same change.

`CMT-006` Comments MUST use valid language and documentation syntax. Typography MUST NOT break generators, formatters, or type checkers.

`CMT-007` Comments SHOULD NOT restate obvious code and MUST NOT retain stale explanations.

`CMT-008` For unclear flow, you SHOULD first improve names, simplify branches, or split functions by responsibility. Comment nearby only if context is still needed to judge correctness.

## 7. Git commit messages

`GIT-001` A commit message MUST start with a header, followed by an optional body and an optional footer. Leave one blank line between sections. Limit each line to 100 characters.

`GIT-002` The header MUST follow `<type>(<scope>): <subject>` with one space after the ASCII colon. Only `scope` and its enclosing parentheses may be omitted together. For changes spanning multiple scopes, you MAY use `*`.

`GIT-003` You MUST choose the `type` that matches the change.

- `feat` for new features, `fix` for bug fixes, `refactor` for refactoring, `perf` for performance or user experience improvements, `style` for formatting only, `docs` for documentation, and `test` for tests.
- `build` for builds or dependencies, `ci` for continuous integration, and `chore` for build processes or supporting tools.
- `revert` for reversions, `merge` for merges, and `sync` for synchronizing fixes across branches.

`GIT-004` You MUST use the present tense and imperative mood in both the `subject` and the body. Keep the subject short and omit trailing punctuation. Start an English subject with a lowercase letter. Explain the motivation in the body and compare the behavior before and after the change.

`GIT-005` If the commit closes a GitHub issue, you MUST list it in the footer (e.g. `Closes #123`). For breaking changes, you MUST start the footer entry with `Breaking CHANGE:`, followed by one space or two newline characters, then the description.

## 8. Final review

- Can the Owner verify the flow, conditions, boundaries, and exceptions directly?
- Are side effects and failure states clear?
- Are any jumps, abstractions, comments, or edits unnecessary?

Verify project conventions, exempt content, and unchanged behavior for comment-only edits.
