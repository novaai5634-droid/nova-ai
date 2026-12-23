/**
 * math-tool.ts — حاسبة داخلية آمنة (بلا eval).
 * كتحسب التعبير الحسابي فـ الكود وكتحقن النتيجة، باش الموديل ما يغلطش.
 */

export type MathHint = { expr: string; value: number };

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
}

function normalizeOps(s: string): string {
  return s
    .replace(/[×✕xX⋅·]/g, "*")
    .replace(/[÷∕]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/٫/g, ".")
    .replace(/مقسوم على/g, "/")
    .replace(/زائد|زيد/g, "+")
    .replace(/ناقص/g, "-")
    .replace(/ضرب|في/g, "*")
    .replace(/تقسيم/g, "/");
}

type Token = { type: "num"; value: number } | { type: "op"; value: string };

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const num = Number(expr.slice(i, j));
      if (!Number.isFinite(num)) return null;
      tokens.push({ type: "num", value: num });
      i = j;
      continue;
    }
    if ("+-*/^%()".includes(c)) { tokens.push({ type: "op", value: c }); i++; continue; }
    return null;
  }
  return tokens;
}

const PREC: Record<string, number> = { "^": 4, "*": 3, "/": 3, "%": 3, "+": 2, "-": 2 };

export function evaluateExpression(expr: string): number | null {
  if (!expr || !/[0-9]/.test(expr)) return null;
  const tokens = tokenize(expr);
  if (!tokens || tokens.length === 0) return null;

  const output: Array<number | string> = [];
  const ops: string[] = [];
  let prev: "num" | "op" | "close" | null = null;

  for (const tk of tokens) {
    if (tk.type === "num") { output.push(tk.value); prev = "num"; continue; }
    const op = tk.value;

    if (op === "(") { ops.push(op); prev = "op"; continue; }

    if (op === ")") {
      while (ops.length && ops[ops.length - 1] !== "(") output.push(ops.pop() as string);
      if (!ops.length) return null;
      ops.pop();
      prev = "close";
      continue;
    }

    if ((op === "-" || op === "+") && (prev === null || prev === "op")) output.push(0);

    while (ops.length) {
      const top = ops[ops.length - 1];
      if (top === "(") break;
      if (PREC[top] >= PREC[op]) output.push(ops.pop() as string);
      else break;
    }
    ops.push(op);
    prev = "op";
  }

  while (ops.length) {
    const o = ops.pop() as string;
    if (o === "(") return null;
    output.push(o);
  }

  const st: number[] = [];
  for (const x of output) {
    if (typeof x === "number") { st.push(x); continue; }
    const b = st.pop();
    const a = st.pop();
    if (a === undefined || b === undefined) return null;
    let v: number;
    switch (x) {
      case "+": v = a + b; break;
      case "-": v = a - b; break;
      case "*": v = a * b; break;
      case "/": if (b === 0) return null; v = a / b; break;
      case "%": if (b === 0) return null; v = a % b; break;
      case "^": v = Math.pow(a, b); break;
      default: return null;
    }
    st.push(v);
  }

  if (st.length !== 1 || !Number.isFinite(st[0])) return null;
  return Math.round(st[0] * 1e10) / 1e10;
}

export function detectArithmetic(input: string): MathHint | null {
  if (!input) return null;
  const s = normalizeOps(normalizeDigits(input));

  const pct = /([0-9]+(?:\.[0-9]+)?)\s*%\s*(?:من|of)\s*([0-9]+(?:\.[0-9]+)?)/.exec(s);
  if (pct) {
    const value = (Number(pct[1]) / 100) * Number(pct[2]);
    if (Number.isFinite(value)) return { expr: `${pct[1]}% × ${pct[2]}`, value: Math.round(value * 1e10) / 1e10 };
  }

  const parts = s.match(/[0-9.()+\-*/^%\s]+/g) ?? [];
  let best: MathHint | null = null;

  for (let p of parts) {
    p = p.trim().replace(/[+\-*/^%]+$/, "").trim();
    if (!/[0-9]/.test(p)) continue;
    if (!/[+\-*/^%]/.test(p.replace(/^-/, ""))) continue;
    const nums = p.match(/[0-9]+(?:\.[0-9]+)?/g) ?? [];
    if (nums.length < 2) continue;

    let cand = p;
    for (let guard = 0; guard < 8 && cand.length > 2; guard++) {
      const v = evaluateExpression(cand);
      if (v !== null) {
        if (!best || cand.length > best.expr.length) best = { expr: cand, value: v };
        break;
      }
      cand = cand.slice(1).trim();
    }
  }
  return best;
}

export function mathHintFor(input: string): string | null {
  const hit = detectArithmetic(input);
  if (!hit) return null;
  return (
    `[حاسبة Nova — نتيجة محسوبة آلياً] ${hit.expr} = ${hit.value}. ` +
    `استعمل هاد الرقم بالضبط فـ جوابك، ولا تعاود الحساب بيدك.`
  );
}

export function applyMathHint(system: string, input: string): string {
  const hint = mathHintFor(input);
  return hint ? system + "\n\n" + hint : system;
}
