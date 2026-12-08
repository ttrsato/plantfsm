// Pure helpers for transition labels (no vscode import, unit-testable).
// A transition label is the text after ':' on a line that contains an arrow.
// Line numbers are preserved by stripLabels: it only cuts the tail of a line.

function findLabel(line: string): { colon: number; label: string } | null {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("'") || trimmed.startsWith('@')) {
    return null;
  }
  let arrowEnd = -1;
  const longArrow = line.indexOf('-->');
  if (longArrow >= 0) {
    arrowEnd = longArrow + 3;
  } else {
    const shortArrow = line.indexOf('->');
    if (shortArrow >= 0) {
      arrowEnd = shortArrow + 2;
    }
  }
  if (arrowEnd < 0) {
    return null;
  }
  const colon = line.indexOf(':', arrowEnd);
  if (colon < 0) {
    return null;
  }
  const label = line.slice(colon + 1).trim();
  if (!label) {
    return null;
  }
  return { colon, label };
}

export function extractLabels(text: string): Record<number, string> {
  const out: Record<number, string> = {};
  const lines = text.split(/\r\n|\r|\n/);
  lines.forEach((line, i) => {
    const found = findLabel(line);
    if (found) {
      out[i] = found.label;
    }
  });
  return out;
}

export function stripLabels(text: string): string {
  const lines = text.split(/\r\n|\r|\n/);
  return lines
    .map((line) => {
      const found = findLabel(line);
      return found ? line.slice(0, found.colon).trimEnd() : line;
    })
    .join('\n');
}
