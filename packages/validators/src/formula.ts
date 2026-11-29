const DANGEROUS_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes CSV/XLSX formula injection (DDE / spreadsheet execution) per ADR-008.
 * Any user-supplied cell starting with =, +, -, @, tab, or CR is prefixed with a single quote.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (text.length === 0) return '';
  return DANGEROUS_PREFIX_RE.test(text) ? `'${text}` : text;
}

const ALLOWED_FUNCTIONS = new Set(['SUM', 'AVERAGE', 'ROUND', 'IF', 'MIN', 'MAX', 'COUNT']);

/**
 * Validates custom teacher-authored XLSX formulas against a strict safe allowlist (ADR-008).
 */
export function validateSafeFormula(formula: string): { valid: boolean; reason?: string } {
  const trimmed = formula.trim();
  if (!trimmed.startsWith('=')) {
    return { valid: false, reason: 'Formula harus diawali tanda =' };
  }
  const fnMatches = trimmed.toUpperCase().match(/[A-Z_][A-Z0-9_.]*(?=\s*\()/g) ?? [];
  for (const fn of fnMatches) {
    if (!ALLOWED_FUNCTIONS.has(fn)) {
      return { valid: false, reason: `Fungsi '${fn}' tidak termasuk daftar izin aman` };
    }
  }
  if (/[\r\n]|!CMD|WEBSERVICE|HYPERLINK|IMPORTXML/i.test(trimmed)) {
    return { valid: false, reason: 'Formula mengandung pola terlarang' };
  }
  return { valid: true };
}
