---
spec: chinese-technical-writing-ai
version: 1.0.0
language: en
---

# Technical writing guide

English | [中文](document-style-guide.zh.md)

## 1. Purpose

Use this guide to write, edit, and review Chinese technical documents, comments, and docstrings.

Adapted from [Chinese technical writing guidelines](https://github.com/ruanyf/document-style-guide).

## 2. Applying the rules

### 2.1 Requirement levels

Apply section 2.2, then section 3, before interpreting these levels.

- **MUST** means required. **MUST NOT** means prohibited.
- **SHOULD** means follow by default. **SHOULD NOT** means avoid by default. Both allow exceptions for good reasons.
- **MAY** means optional.

Cite stable rule IDs in reviews. Never reuse deleted IDs.

### 2.2 Precedence

`GEN-001` In conflicts, follow explicit user requirements for this task, then stated project conventions and toolchain constraints, then this guide.

`GEN-002` Specific rules override general ones. Official names, interface definitions, and tool syntax override typography.

### 2.3 Defaults

Where alternatives exist, you SHOULD follow consistent usage in the document. Otherwise, you SHOULD leave four-digit numbers ungrouped, join ranges with `～`, and omit spaces around dashes.

## 3. Scope and exemptions

`AI-001` You MUST apply this guide to new or edited Chinese technical documents, READMEs, tutorials, interface documentation, comments, and docstrings in any format, including chat.

`AI-002` Rules cover English terms and numbers within Chinese prose. English sentences follow project conventions, defaulting to `PUN-001` and `PUN-103` for punctuation.

`AI-003` Reviews and edits MUST stay within the task. Do not reformat entire files just for consistency.

`AI-004` Formatting MUST preserve the syntax or original form of the following.

- Code, including inline code and fenced blocks, commands, configuration, paths, filenames, URLs.
- Identifiers, parameters, types, versions, protocol fields, signatures.
- Logs, error messages, verbatim output and quotations, machine-readable data, required tool markup.

`AI-005` Exempt only those spans. Chinese prose in comments and docstrings (even inside code blocks) and explanations outside blocks MUST follow this guide.

`AI-006` Edits limited to documents, comments, or docstrings MUST NOT change executable behavior. Correct or report discrepancies with code as requested.

## 4. Workflow

`AI-101` Identify readers, deliverable, project conventions, and exempt spans before selecting rules.

`AI-102` Technical claims MUST rest on project code, observed results, or reliable sources. Never invent facts.

`AI-103` You MUST flag unverified claims and distinguish conjecture from fact.

`AI-104` Keep examples brief, accurate, and consistent. You MUST test code and commands before claiming they work. If testing is impossible, you MUST disclose the limitation.

`AI-105` Edits MUST preserve valid information, user changes, and necessary terms. Technical meaning MUST take precedence over phrasing, length, and typography.

`AI-106` Before delivery, you MUST run the checks in section 9 and address findings. Report individual checks only on request.

## 5. Paragraphs

`PAR-001` Each paragraph MUST cover one topic.

`PAR-002` You SHOULD open with the topic sentence, then develop its idea.

`PAR-003` In fixed layouts only, paragraphs MUST fit within 7 lines and SHOULD stay within 4.

`PAR-004` Ordinary paragraphs MUST start flush left with one blank line between them. Preserve indentation for lists, code, and syntax.

`PAR-005` Tone SHOULD be calm and affirmative. Avoid exclamations.

## 6. Sentences and wording

`TXT-001` Unpunctuated sentences and comma-separated clauses SHOULD stay within 20 characters. Allow 21–29, and 30–40 only if clear. Above 40, you MUST split or rewrite unless the meaning is clear and splitting would distort it.

`TXT-002` Sentences joined by commas MUST stay within 100 characters. In the final fixed layout, they MUST fit within 3 lines. Count rendered characters excluding code and URLs.

`TXT-101` You SHOULD use simple or compound sentences. Avoid deep nesting.

`TXT-102` You SHOULD use affirmative phrasing. When it conveys the original meaning clearly and accurately, you MUST NOT use a double negative. This guide also treats sentences that negate both a condition and its consequence as double negatives.

```text
错误：没有删除权限的用户，不能删除此文件。
正确：用户必须拥有删除权限，才能删除此文件。
```

`TXT-103` You SHOULD prefer active voice.

`TXT-104` You MUST use standard, familiar modern Chinese. Avoid slang, obscure or invented terms, and needless classical expressions.

`TXT-105` You MUST distinguish adjective + 的 + noun, adverb + 地 + verb, and verb + 得 + complement.

`TXT-106` Pronouns MUST refer unambiguously to one thing. Repeat nouns as needed.

`TXT-107` You SHOULD avoid stacked modifiers. State conditions and explanations separately.

`TXT-108` Each concept MUST have one consistent name per document. Use that name or its defined abbreviation directly.

`TXT-109` You SHOULD explain each point fully once and refer back elsewhere. Where readers decide or act, you MAY briefly repeat necessary conditions, limits, or consequences.

For example, state the limit at submission and link to retry details.

```text
每批最多提交 50 笔订单。超限时整批提交失败。重试方法见第 3 节。
```

`TXT-110` You MUST explicitly map each information category to its file or section when describing both.

`TXT-111` Descriptions of priority or conflict resolution MUST identify competing requirements, deciding conditions, and priority order.

## 7. Spacing

`SPC-001` One ASCII space MUST separate Chinese characters from half-width English words or abbreviations, as in 启动 Windows 系统.

`SPC-002` Half-width numbers and percentages MUST follow the same rule. Attach % to the number.

`SPC-003` Numbers and unit symbols MUST have one ASCII space between them, as in 20 °C. For %, see `SPC-002`.

`SPC-004` Full-width punctuation MUST NOT have spaces next to half-width English, digits, or %. For dashes, see `PUN-110`.

## 8. Punctuation

`PUN-001` Chinese sentences MUST use full-width punctuation. For half-width exceptions see `PUN-107` (times), `PUN-111` (hyphens), section 12 (numbers), and `ENG-002` (abbreviations). English sentences use half-width punctuation.

`PUN-002` After a manual break, lines MUST NOT start with any of `。？！，、；：`.

`PUN-003` Headings MUST NOT end in any of `。，、；：`. Allow question, exclamation, quotation, and title marks or parentheses.

`PUN-101` Body statements and commands MUST end in `。` after any closing parenthesis. Use `？` for questions and `！` for exclamations.

`PUN-102` Use `，` for pauses. You SHOULD avoid comma chains. Split sentences or use `；` where appropriate.

`PUN-103` In Chinese sentences, punctuation separating parallel terms (even English ones) MUST be `、`. You SHOULD use 和 before the last item. Omit `、` at conjunctions, as in Python、Go 和 Rust. English sentences use ASCII commas.

`PUN-104` A semicolon `；` marks a pause between parallel clauses in a compound sentence.

`PUN-105` Quotations MUST use `“ ”` with `‘ ’` inside.

`PUN-106` Parenthetical notes MUST use `（）` without surrounding spaces.

`PUN-107` Colons introducing explanations MUST use `：`. Times use ASCII colons, as in `8:00`.

`PUN-108` Ellipses MUST use `⋯⋯`. Never use `。。。` or `...` or combine ellipses with 等.

`PUN-109` You SHOULD avoid exclamation marks and MUST NOT repeat `！` or `!`.

`PUN-110` Dashes MUST span two Chinese characters (`——`). Use consistent spacing. If the project requires spaces, use one ASCII space per side.

`PUN-111` Conventionally hyphenated terms MUST use ASCII `-`. Leave others intact. Figure and table number parts MUST use `-`, as in 图 1-1. For ranges see `NUM-004`.

## 9. Final review

You MUST check new or changed content in order.

1. Check scope, exempt spans, and unchanged behavior under `AI-006`.
2. Verify claims and examples, disclose limits, and credit sources (section 14).
3. Check heading levels, paragraph focus, and filenames.
4. Review length, negatives, passive voice, and ambiguous pronouns.
5. Check timing, consistent action terms, justified exclusions, and scannability. Put prerequisites first.
6. Check names, references, and mappings. Keep essential reminders without redundancy.
7. Check spacing, punctuation, numbers, and English conventions.
8. Check consistency and resolve conflicts under section 2.2.

Fix MUST and MUST NOT violations before delivery. For overrides under `GEN-001`, you SHOULD cite the affected rule ID and explain why.

## 10. Document structure and filenames

`DOC-001` Headings MUST use levels 1–4. Reserve level 1 for the document title and use deeper levels for subsections.

`DOC-002` You MUST NOT skip heading levels.

`DOC-003` A heading with subheadings SHOULD have at least two. Merge a lone subheading into its parent.

`DOC-004` Subheadings SHOULD NOT repeat their parent's title.

`DOC-005` You SHOULD use level 4 sparingly. Prefer lists for short parallel items under level 3.

`DOC-101` Complete software manuals MUST include a product and documentation overview, beginner tutorials, environment prerequisites, and configuration instructions. Quick start, installation, advanced topics, interface reference, FAQ, and appendices are optional. Short documents are exempt.

`DOC-201` New document filenames MUST use half-width characters without spaces or Chinese characters.

`DOC-202` Filenames SHOULD use lowercase English letters. Separate words with ASCII hyphens `-`, as in `advanced-usage.md`.

`DOC-203` Conventional names such as `README.md`, `LICENSE`, `AGENTS.md`, and `SPEC.md` MAY use uppercase.

## 11. Instructions

Keep the stage, action, and object together.

`TXT-201` Instructions MUST specify when or under what conditions to act. Avoid vague timing.

`TXT-202` Action terms MUST stay consistent throughout a procedure. Before introducing a new action, explain who acts, when, and how it relates to previous actions.

`TXT-203` Once a count, range, or complete list defines the scope, you MUST NOT add unrelated exclusions for emphasis. Explain necessary exclusions.

`TXT-204` Steps, filenames, parameters, and other objects MUST be easy to scan. Use lists for multiple items and inline code for identifiers. Avoid runs of plain lines.

`TXT-205` Safety and branching prerequisites MUST precede the action. State each branch condition first.

Instructions SHOULD explain what the content is, how to integrate it, and how it takes effect, in order. General precedence and activation rules can follow setup.

## 12. Numbers

`NUM-001` Arabic numerals MUST use half-width digits.

`NUM-002` Integer parts of 5 or more digits MUST use ASCII commas to group thousands. Four digits default to no grouping. Never group years or identifiers. Preserve versions and code under `AI-004`.

`NUM-003` Money MUST use Arabic numerals. Put the currency symbol before the amount or the Chinese currency name after it. English currency names SHOULD follow ISO 4217.

`NUM-004` Ranges default to `～`. Alternatives are `—` and 至. You SHOULD use one form consistently and SHOULD repeat units or percent signs at both ends, as in 67%～89%.

`NUM-005` You MUST distinguish the increase (增加了 2 GB) from the result (增至 8 GB).

`NUM-006` You MUST distinguish the decrease (降低了 20 ms) from the result (降至 80 ms).

`NUM-007` You MUST NOT use 降低 N 倍 or 减少 N 倍. Give a percentage or exact ratio.

## 13. English and translation

`ENG-001` English plurals SHOULD use the usual singular form in Chinese when marking plurality adds nothing.

`ENG-002` Foreign abbreviations MAY use ASCII periods, as in `U.S.A.`. Preserve official spellings under `GEN-002`.

`ENG-003` Chinese translations MUST replace English ellipses with Chinese ones and MUST enclose book and film titles in `《》`.

`ENG-004` Terms and abbreviations familiar to readers MAY go unexplained. At first use, you SHOULD give a Chinese gloss in parentheses for potentially unfamiliar English terms. For abbreviations needing definition, you MUST give the full English name and Chinese name at first use. You MAY then use the abbreviation alone.

`ENG-005` Proper names SHOULD retain official spelling and case. Common terms SHOULD use lowercase. Do not capitalize every word just because it is English.

## 14. Attribution and sources

`REF-001` You MUST credit third-party content. External images MUST have credits directly below or at the document's end. For existing quotations or images of uncertain origin, see `REF-003`.

`REF-002` Full reproductions MUST prominently credit the author and source at the start and link to the original.

`REF-003` You MUST NOT invent authors, sources, quotations, or links. If an existing quotation or image has an unverifiable source, you MUST keep known details and mark it “来源未核实”. This exception excludes new citations and full reproductions.
