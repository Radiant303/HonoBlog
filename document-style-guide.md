---
spec: chinese-technical-writing-ai
version: 1.0.0
language: en
---

# Technical writing guide

English | [中文](document-style-guide.zh.md)

## 1. Purpose

Use this guide to write, revise, and review technical documentation, comments, and docstrings in Chinese.

Adapted from [Chinese technical writing guidelines](https://github.com/ruanyf/document-style-guide).

## 2. Applying the rules

### 2.1 Requirement levels

Apply the precedence rules in section 2.2, then determine scope and exemptions under section 3. These levels apply to the remaining rules.

- **MUST** means required.
- **MUST NOT** means prohibited.
- **SHOULD** means follow by default unless there is a good reason to deviate.
- **SHOULD NOT** means avoid by default unless there is a good reason for an exception.
- **MAY** means optional.

Rule IDs are stable. Cite them in review comments, for example, “violates `SPC-001`”. Never reuse the ID of a deleted rule.

### 2.2 Precedence

`GEN-001` Resolve conflicts in descending order of priority.

1. The user's explicit requirements for the current task.
2. The target project's stated conventions and toolchain constraints.
3. This guide.

`GEN-002` Within this guide, specific rules override general ones. Official names, interface definitions, and tool syntax take precedence over typography.

### 2.3 Defaults

Where a rule allows multiple forms, you SHOULD follow the document's existing consistent usage. Otherwise, you SHOULD use these defaults in new or changed content.

| Context | Default | Rule |
| --- | --- | --- |
| Four-digit numbers | Omit the thousands separator | `NUM-002` |
| Numeric ranges | Join the endpoints with `～` | `NUM-004` |
| Dashes | Omit surrounding spaces | `PUN-110` |

## 3. Scope and exemptions

### 3.1 Scope

`AI-001` You MUST apply this guide when adding or editing the following content.

- Technical documents, READMEs, tutorials, and interface documentation in Markdown or other formats.
- Chinese comments and docstrings in code, as defined in `AI-005`.
- Any of the above delivered directly in a conversation.

`AI-002` This guide covers Chinese prose, including English terms and numbers within Chinese sentences. For complete English sentences, follow the project's English conventions. If the project has no rules for English punctuation, apply `PUN-001` and `PUN-103`.

`AI-003` When editing existing files, you MUST limit review and changes to the task. Avoid reformatting entire files for consistency.

### 3.2 Exemptions

`AI-004` When applying Chinese typography, you MUST preserve the syntax or original form of the following material. Apply `AI-005` to comments and docstrings.

- Code, commands, configuration, paths, filenames, and URLs.
- Identifiers, parameters, types, versions, protocol fields, and interface signatures.
- Logs, error messages, and output that must remain verbatim.
- Inline code, code blocks, machine-readable data, and verbatim external quotations.
- Markup required by formatters or documentation generators.

`AI-005` Exemptions apply only to the relevant spans. Chinese prose in new or edited comments and docstrings MUST follow this guide. Preserve syntax and technical identifiers under `AI-004`. Chinese explanations outside code blocks also follow this guide.

`AI-006` When editing only documentation, comments, or docstrings, you MUST NOT change executable behavior. If the description conflicts with the code, correct the description or report the discrepancy as the task requires.

## 4. Workflow

`AI-101` Before writing, identify the readers, deliverable, project conventions, and exempt spans. Then select the applicable rules.

`AI-102` You MUST base claims about code behavior, commands, parameters, configuration, and versions on project code, observed results, or reliable sources. Never invent facts.

`AI-103` You MUST identify any facts you could not verify. Keep conjecture distinct from fact.

`AI-104` Keep examples short, accurate, and consistent with the text. You MUST test commands or code before claiming they work. If you cannot test them, you MUST disclose the limitation.

`AI-105` When revising content, you MUST preserve valid information, user edits, and necessary technical terms. Keep the meaning intact when editing for style.

`AI-106` Before delivery, you MUST complete the checks in section 13 and address any findings. Report individual checks only if the user asks.

## 5. Document structure and filenames

### 5.1 Headings

`DOC-001` You MUST limit headings to the 4 levels shown below. Level 1 is the document title. Each subsequent level introduces a subsection. Do not use levels 5 or deeper.

```markdown
# 文章标题

## 主要部分

### 下级主题

#### 具体方面
```

`DOC-002` You MUST NOT skip heading levels. For example, a level 3 heading cannot be a direct child of a level 1 heading.

`DOC-003` A heading with subheadings SHOULD have at least 2. Merge a lone subheading into its parent.

`DOC-004` A subheading SHOULD NOT repeat its parent's title.

`DOC-005` You SHOULD use level 4 headings sparingly. Prefer lists for short parallel items under a level 3 heading.

### 5.2 Manuals

`DOC-101` A complete software manual MUST include the required modules in the table. Include optional modules as needed. Short documents are exempt.

| Module | Requirement | Content |
| --- | --- | --- |
| Introduction | Required | Overview of the product and documentation |
| Quick start | Optional | Shortest route to basic use |
| Getting started | Required | Beginner tutorials |
| Environment setup | Required | Prerequisites |
| Installation | Optional | Installation instructions |
| Configuration | Required | Configuration instructions |
| Advanced topics | Optional | Intermediate and advanced usage or development |
| Interface reference | Optional | Details of each interface |
| FAQ | Optional | Frequently asked questions and answers |
| Appendices | Optional | Glossary, best practices, troubleshooting, release notes, and feedback channels |

### 5.3 Filenames

`DOC-201` New document filenames MUST use half-width characters. Exclude spaces, full-width characters, and Chinese characters.

`DOC-202` Filenames SHOULD use lowercase English letters. Separate words with an ASCII hyphen `-`.

`DOC-203` Conventional names such as `README.md`, `LICENSE`, `AGENTS.md`, and `SPEC.md` MAY use uppercase letters.

```text
错误：名词 解释.md
正确：glossary.md
不佳：advanced_usage.md
正确：advanced-usage.md
```

## 6. Paragraphs

`PAR-001` Each paragraph MUST cover a single topic.

`PAR-002` The topic sentence SHOULD come first. The rest of the paragraph should develop that idea.

`PAR-003` Paragraphs MUST fit within 7 lines in the target layout and SHOULD stay within 4.

`PAR-004` You MUST separate ordinary paragraphs with one blank line. Start each paragraph without indentation or leading whitespace. Preserve indentation for lists, code blocks, and syntax that requires it.

`PAR-005` Paragraphs SHOULD use a calm, affirmative tone. Avoid exclamations.

## 7. Sentences and wording

### 7.1 Sentence length

`TXT-001` Unpunctuated sentences and clauses separated by commas SHOULD stay within 20 characters. Apply the following limits to longer passages.

| Characters | Action |
| --- | --- |
| 21～29 | Acceptable |
| 30～40 | Acceptable only when the meaning is clear |
| Over 40 | You MUST split or rewrite the text |

`TXT-002` A sentence joined by commas MUST fit within both 100 characters and 3 lines of body text.

Count characters in rendered prose and lines in the target layout. Exclude code and URLs from the character count.

### 7.2 Sentence style

`TXT-101` You SHOULD use simple and compound sentences. Avoid deeply nested clauses.

`TXT-102` You SHOULD express ideas affirmatively and MUST NOT use double negatives.

```text
错误：没有删除权限的用户，不能删除此文件。
正确：用户必须拥有删除权限，才能删除此文件。
```

`TXT-103` You SHOULD use the active voice. Avoid unnecessary passive constructions.

`TXT-104` You MUST use standard, familiar modern Chinese. Avoid slang, obscure words, invented terms, and unnecessary classical expressions.

`TXT-105` You MUST distinguish 的, 地, and 得. Use 的 after an adjective modifying a noun, 地 after an adverb modifying a verb, and 得 after a verb introducing a complement.

`TXT-106` Pronouns such as 其, 该, 此, and 这 MUST have a single clear referent. Repeat the noun when the reference could be ambiguous.

`TXT-107` You SHOULD avoid stacking modifiers before a noun. Move conditions and explanations into separate sentences.

`TXT-108` You MUST use one consistent name for each concept throughout a document. Once you define an abbreviation, refer to the concept by its name or abbreviation. Avoid references that require inference.

```text
错误：入口文件、加载入口和索引文件交替指代 AGENTS.md。
正确：全文统一使用 AGENTS.md。
```

`TXT-109` You SHOULD explain each point fully in one place and refer back to it elsewhere. Repeat information only when adding details or use cases.

`TXT-110` When describing information categories and the files or sections that contain them, you MUST state which content belongs where.

```text
正确：代码与注释规则位于 code-style-guide.md，中文文档规则位于 document-style-guide.md。
```

`TXT-111` When describing priority or conflict resolution, you MUST name both sides, the condition for deciding, and the order of precedence. Make clear which requirement takes priority over which.

```text
错误：用户要求和目标项目已有约定优先。
正确：规则冲突时，先执行当前任务的明确要求，再执行项目已有规范，最后执行本规范。
```

### 7.3 Instructions

Keep the stage, action, and object clear together so readers can follow each step without switching context.

`TXT-201` Instructions MUST state when or under what conditions to act. Avoid vague conditions such as “in actual use”.

`TXT-202` You MUST use consistent action terms throughout a procedure. Before introducing a new action, identify the actor, timing, and relationship to existing actions.

`TXT-203` When a count, range, or complete list already defines the scope, you MUST NOT add unrelated exclusions for emphasis. Explain the reason for any necessary exclusion.

`TXT-204` You MUST make steps, filenames, parameters, and other objects easy to scan. Use lists for multiple items and inline code for technical identifiers. Avoid runs of unformatted lines.

```text
错误：实际使用时，只将以下 3 个文件复制到目标项目根目录：
AGENTS.md
code-style-guide.md
document-style-guide.md
无需复制或加载 README.md。
```

```markdown
正确：如果目标项目根目录中没有 `AGENTS.md`，将以下文件复制到该目录：

- `AGENTS.md`
- `code-style-guide.md`
- `document-style-guide.md`
```

`TXT-205` You MUST put prerequisites that affect safety or branch selection before the corresponding action. Where a procedure branches, state the condition before each action.

Instructions SHOULD explain what the content is, how to integrate it, and how it takes effect, in that order. General precedence and activation rules can follow the setup steps to keep the instructions focused on the current stage.

## 8. Spacing

`SPC-001` You MUST put one ASCII space between a Chinese character and an English word or abbreviation in half-width characters.

```text
错误：本文介绍如何快速启动Windows系统。
正确：本文介绍如何快速启动 Windows 系统。
```

`SPC-002` You MUST put one ASCII space between a Chinese character and a half-width Arabic numeral. Apply the same rule to percentages. Keep the percent sign next to the number.

```text
正确：2011 年 5 月 15 日，我订购了 5 台笔记本电脑。
正确：今年我国经济增长率为 6.5%。
```

`SPC-003` You MUST put one ASCII space between a number and a unit symbol such as `GB`, `h`, or `°C`. For percent signs, apply `SPC-002`.

```text
正确：16 GB
正确：1 h = 60 min = 3600 s
正确：20 °C
```

`SPC-004` You MUST NOT insert spaces between full-width punctuation and adjacent half-width English text, Arabic numerals, or percent signs. For spacing around dashes, apply `PUN-110`.

```text
错误：他的电脑是 MacBook Air 。
正确：他的电脑是 MacBook Air。
```

## 9. Punctuation

### 9.1 General rules

`PUN-001` Chinese sentences MUST use full-width punctuation. For half-width symbols in times, hyphenated terms, numbers, and foreign abbreviations, see `PUN-107`, `PUN-111`, section 10, and `ENG-002`, respectively. Use half-width English punctuation in complete English sentences.

`PUN-002` When inserting manual line breaks, you MUST NOT start a line with a period, question mark, exclamation mark, comma, enumeration comma, semicolon, or colon.

`PUN-003` Headings MUST NOT end with a period, comma, enumeration comma, semicolon, or colon. Question marks, exclamation marks, quotation marks, parentheses, and title marks are allowed.

### 9.2 Specific marks

`PUN-101` Statements and commands in Chinese body text MUST end with a full-width period `。`. If a final parenthesis adds a note, place the period after the closing parenthesis. End questions with `？` and exclamations with `！`. For headings, see `PUN-003`.

```text
错误：关于文件的输出，请参照第 1.3 节（见第 26 页。）
正确：关于文件的输出，请参照第 1.3 节（见第 26 页）。
```

`PUN-102` A comma `，` marks a normal pause within a sentence. You SHOULD avoid long chains of clauses joined by commas. Use periods or semicolons where the meaning warrants them.

`PUN-103` When punctuation separates parallel terms in a Chinese sentence, you MUST use the enumeration comma `、`, even for English terms. You SHOULD introduce the final item with 和. Omit the enumeration comma where a conjunction such as 和 or 或 already joins the terms.

```text
错误：我最欣赏的科技公司有 Google, Facebook, 腾讯, 阿里和百度等。
正确：我最欣赏的科技公司有 Google、Facebook、腾讯、阿里和百度等。
```

Use ASCII commas between items in a complete English sentence.

`PUN-104` A semicolon `；` marks a pause between parallel clauses in a compound sentence.

`PUN-105` Chinese quotations MUST use full-width double quotation marks `“ ”`. Use full-width single quotation marks `‘ ’` for a quotation inside another quotation.

`PUN-106` Parenthetical notes MUST use full-width parentheses `（）` without surrounding spaces.

`PUN-107` A colon introducing an explanation MUST be full-width `：`. Use an ASCII colon in times such as `8:00`.

`PUN-108` A Chinese ellipsis MUST take the form `⋯⋯`. Never use `。。。` or `...` or combine the ellipsis with 等.

`PUN-109` You SHOULD avoid exclamation marks and MUST NOT repeat them in either full-width or half-width form.

`PUN-110` A Chinese dash MUST span 2 Chinese characters and take the form `——`. Omit surrounding spaces by default. If the project calls for spacing, use one ASCII space on each side. Be consistent throughout the document.

`PUN-111` You MUST use the ASCII hyphen `-` in compounds formed from two nouns and in figure and table numbers, as in 氧化-还原反应 and 图 1-1. For numeric ranges, apply `NUM-004`.

## 10. Numbers

`NUM-001` Arabic numerals MUST use half-width digits. Full-width digits are prohibited.

`NUM-002` When the integer part has 5 or more digits, you MUST use ASCII commas as thousands separators. Omit them by default for 4 digits. Leave years and identifiers ungrouped. Preserve versions and numbers in code under `AI-004`.

```text
正确：1000
正确：10,000
正确：1,258,000
```

`NUM-003` Monetary amounts MUST use Arabic numerals. Place the currency symbol before the number or the Chinese currency name after it.

```text
正确：$1000
正确：1000 美元
```

English currency names SHOULD follow ISO 4217.

`NUM-004` Use the full-width wave dash `～` for ranges by default. A single dash `—` or 至 is also acceptable. You SHOULD use the same form throughout a document. If a range has a unit or percent sign, you SHOULD include it at both ends.

```text
正确：132 kg～234 kg
正确：67%～89%
正确：-20 °C～-10 °C
```

`NUM-005` You MUST use 增加了 for the size of an increase and MUST use 增加到 for the resulting value.

`NUM-006` You MUST use 降低了 for the size of a decrease and MUST use 降低到 for the resulting value.

`NUM-007` You MUST NOT describe a decrease as 降低 N 倍 or 减少 N 倍. Use a percentage or an exact ratio.

## 11. English and translation

`ENG-001` When translating English plurals into Chinese, you SHOULD use the usual singular concept. Omit plural markers that add no meaning.

`ENG-002` Foreign abbreviations MAY use ASCII periods `.`, as in `U.S.A.` and `Inc.`. Preserve official spellings under `GEN-002`.

`ENG-003` When translating into Chinese, you MUST replace English ellipses with Chinese ones. You MUST enclose book and film titles in `《》`.

`ENG-004` At first use, you SHOULD give a Chinese gloss in parentheses after an English term. When a foreign abbreviation needs a definition, you MUST give its full English name and Chinese name at first use. Use the abbreviation alone thereafter.

```text
IOC（International Olympic Committee，国际奥林匹克委员会）
```

`ENG-005` You SHOULD preserve official spelling and capitalization for proper names. Common terms SHOULD use lowercase. Avoid capitalizing each word simply because it is English.

## 12. Attribution and sources

`REF-001` You MUST credit third-party content. You MUST cite external images directly below the image or at the end of the document. For existing quotations or images with uncertain sources, apply `REF-003`.

`REF-002` When reproducing a work in full, you MUST prominently credit the author and source at the beginning and link to the original.

`REF-003` You MUST NOT invent authors, sources, quotations, or links. If you cannot verify the source of an existing quotation or image, you MUST retain known information and label it “来源未核实”. This exception excludes new citations and full reproductions.

## 13. Final review

You MUST check new or changed content in this order.

1. **Scope** — Stay within the task. Preserve exempt spans when formatting. For edits limited to documentation, comments, or docstrings, verify that executable behavior is unchanged.
2. **Facts** — Verify technical claims and examples, disclose verification limits, and credit sources under section 12.
3. **Structure** — Check heading levels, paragraph focus, and filenames.
4. **Wording** — Review long sentences, negative phrasing, passive voice, and ambiguous pronouns.
5. **Instructions** — Specify stages, keep action terms consistent, remove redundant exclusions, make objects easy to scan, and put prerequisites first.
6. **Organization** — Use consistent names and direct references. Map each category to its file or section and remove redundant explanations.
7. **Formatting** — Check spacing around English text and numbers, punctuation, numeric formats, and English conventions.
8. **Consistency** — Use consistent forms for similar new or edited content. Resolve conflicts under section 2.2.

Correct violations of MUST and MUST NOT rules before delivery. When a higher-priority requirement overrides this guide under `GEN-001`, you SHOULD cite the affected rule ID and explain why.
