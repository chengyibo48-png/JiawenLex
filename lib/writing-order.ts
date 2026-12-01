const paragraphGap = /(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/;

export function draftParagraphs(body: string) {
  return body.split(paragraphGap).filter((part, index) => index % 2 === 0 && part.trim());
}

export function reorderDraft(body: string, order: number[]) {
  const parts = body.split(paragraphGap);
  const paragraphs = draftParagraphs(body);
  if (paragraphs.length !== order.length || new Set(order).size !== order.length ||
    order.some(index => !Number.isInteger(index) || index < 0 || index >= paragraphs.length)) return body;
  let slot = 0;
  return parts.map((part, index) => index % 2 === 0 && part.trim() ? paragraphs[order[slot++]] : part).join("");
}
