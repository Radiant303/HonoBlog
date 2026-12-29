export function isAsciiDigit(character: string): boolean {
  return character.length === 1 && character >= "0" && character <= "9";
}

export function isDecimalInteger(value: string): boolean {
  for (const char of value) {
    if (!isAsciiDigit(char)) return false;
  }
  return value.length > 0;
}

export function isAsciiAlphanumeric(char: string): boolean {
  return char.length === 1 && (
    (char >= "A" && char <= "Z") || (char >= "a" && char <= "z") || isAsciiDigit(char)
  );
}

export function isAsciiWordChar(char: string): boolean {
  return char === "_" || isAsciiAlphanumeric(char);
}

// 文章地址、评论代码和字数统计都要按 Unicode 通用类别识别字母和数字。
// JavaScript 字符串方法不提供通用类别。大小写转换无法识别“汉”，数字转换无法识别“Ⅲ”。
// 例如，“汉”和“Ⅲ”属于字母或数字，“_”和“🙂”不属于这两类。
const letterOrNumber = /[\p{L}\p{N}]/u;

export function isLetterOrNumber(character: string): boolean {
  return letterOrNumber.test(character);
}

export function isPostSlug(slug: string): boolean {
  const [first, ...rest] = slug;
  if (!first || !isLetterOrNumber(first)) return false;
  return rest.every(character => isLetterOrNumber(character) || "._~-".includes(character));
}
