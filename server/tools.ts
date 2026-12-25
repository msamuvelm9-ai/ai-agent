export interface AgentNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

export type ToolId =
  | 'web_search'
  | 'url_reader'
  | 'calculator'
  | 'current_time'
  | 'unit_converter'
  | 'scratchpad'
  | 'text_inspector';

export interface ToolExecutionContext {
  notes: AgentNote[];
  onNotesChange: (nextNotes: AgentNote[]) => void;
}

export interface ToolDeclaration {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// ---------- Safe Recursive-Descent Math Evaluator ----------

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenizeMath(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error(`Invalid number near "${expr.slice(i - 2, i + 2)}"`);
        numStr += expr[i++];
      }
      if (i < expr.length && (expr[i] === 'e' || expr[i] === 'E')) {
        numStr += expr[i++];
        if (i < expr.length && (expr[i] === '+' || expr[i] === '-')) {
          numStr += expr[i++];
        }
        if (i >= expr.length || !/[0-9]/.test(expr[i])) {
          throw new Error('Invalid scientific notation');
        }
        while (i < expr.length && /[0-9]/.test(expr[i])) {
          numStr += expr[i++];
        }
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error(`Invalid numeric literal "${numStr}"`);
      tokens.push({ type: 'number', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression`);
  }
  return tokens;
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x, decimals = 0) => {
    const factor = Math.pow(10, decimals);
    return Math.round(x * factor) / factor;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  log: (x) => Math.log(x),
  ln: (x) => Math.log(x),
  log10: (x) => Math.log10(x),
  log2: (x) => Math.log2(x),
  exp: (x) => Math.exp(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
};

export function evaluateMathExpression(raw: string): number {
  const normalized = raw
    .trim()
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .replaceAll('−', '-')
    .replaceAll('**', '^');

  if (!normalized) throw new Error('Empty expression');
  if (normalized.length > 500) throw new Error('Expression is too long');

  const tokens = tokenizeMath(normalized);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/%]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseUnary();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero');
        left %= right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op') {
      const op = (peek() as { type: 'op'; value: string }).value;
      if (op === '+' || op === '-') {
        consume();
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      if (peek()?.type === 'lparen') {
        const fn = MATH_FUNCTIONS[tok.value];
        if (!fn) throw new Error(`Unknown function "${tok.value}"`);
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing parenthesis for "${tok.value}"`);
        consume();
        return fn(...args);
      }
      if (tok.value in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.value];
      }
      throw new Error(`Unknown identifier "${tok.value}"`);
    }

    throw new Error('Unexpected token in expression');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing input in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not a finite number');
  }
  return result;
}

// ---------- Unit Conversion Tables ----------

const UNIT_GROUPS: Record<string, { base: string; toBase: Record<string, number> }> = {
  length: {
    base: 'm',
    toBase: {
      mm: 0.001,
      cm: 0.01,
      m: 1,
      km: 1000,
      in: 0.0254,
      ft: 0.3048,
      yd: 0.9144,
      mi: 1609.344,
      nmi: 1852,
    },
  },
  mass: {
    base: 'kg',
    toBase: {
      mg: 0.000001,
      g: 0.001,
      kg: 1,
      t: 1000,
      oz: 0.028349523125,
      lb: 0.45359237,
      st: 6.35029318,
    },
  },
  volume: {
    base: 'l',
    toBase: {
      ml: 0.001,
      l: 1,
      tsp: 0.00492892159375,
      tbsp: 0.01478676478125,
      cup: 0.2365882365,
      pt: 0.473176473,
      qt: 0.946352946,
      gal: 3.785411784,
      floz: 0.0295735295625,
    },
  },
  speed: {
    base: 'm/s',
    toBase: {
      'm/s': 1,
      'km/h': 1 / 3.6,
      mph: 0.44704,
      kn: 0.514444444,
      'ft/s': 0.3048,
    },
  },
  time: {
    base: 's',
    toBase: {
      ms: 0.001,
      s: 1,
      min: 60,
      h: 3600,
      d: 86400,
      wk: 604800,
      yr: 31557600,
    },
  },
  data: {
    base: 'b',
    toBase: {
      b: 1,
      kb: 1e3,
      mb: 1e6,
      gb: 1e9,
      tb: 1e12,
      kib: 1024,
      mib: 1024 ** 2,
      gib: 1024 ** 3,
      tib: 1024 ** 4,
    },
  },
};

const UNIT_ALIASES: Record<string, string> = {
  millimeter: 'mm', millimeters: 'mm',
  centimeter: 'cm', centimeters: 'cm',
  meter: 'm', meters: 'm', metre: 'm', metres: 'm',
  kilometer: 'km', kilometers: 'km', kilometre: 'km', kilometres: 'km',
  inch: 'in', inches: 'in',
  foot: 'ft', feet: 'ft',
  yard: 'yd', yards: 'yd',
  mile: 'mi', miles: 'mi',
  milligram: 'mg', milligrams: 'mg',
  gram: 'g', grams: 'g',
  kilogram: 'kg', kilograms: 'kg',
  ton: 't', tonne: 't', tonnes: 't',
  ounce: 'oz', ounces: 'oz',
  pound: 'lb', pounds: 'lb', lbs: 'lb',
  stone: 'st',
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml',
  liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  teaspoon: 'tsp', teaspoons: 'tsp',
  tablespoon: 'tbsp', tablespoons: 'tbsp',
  cups: 'cup',
  pint: 'pt', pints: 'pt',
  quart: 'qt', quarts: 'qt',
  gallon: 'gal', gallons: 'gal',
  'fl oz': 'floz', 'fl.oz': 'floz',
  celsius: 'c', '°c': 'c', degc: 'c',
  fahrenheit: 'f', '°f': 'f', degf: 'f',
  kelvin: 'k',
  'm/sec': 'm/s', mps: 'm/s',
  kph: 'km/h', kmh: 'km/h', 'km/hr': 'km/h',
  'mi/h': 'mph', 'mi/hr': 'mph',
  knot: 'kn', knots: 'kn',
  millisecond: 'ms', milliseconds: 'ms',
  second: 's', seconds: 's', sec: 's',
  minute: 'min', minutes: 'min', mins: 'min',
  hour: 'h', hours: 'h', hr: 'h', hrs: 'h',
  day: 'd', days: 'd',
  week: 'wk', weeks: 'wk',
  year: 'yr', years: 'yr',
  byte: 'b', bytes: 'b',
  kilobyte: 'kb', kilobytes: 'kb',
  megabyte: 'mb', megabytes: 'mb',
  gigabyte: 'gb', gigabytes: 'gb',
  terabyte: 'tb', terabytes: 'tb',
};

function normalizeUnit(unit: string): string {
  const lower = unit.trim().toLowerCase();
  return UNIT_ALIASES[lower] ?? lower;
}

function convertUnits(value: number, fromRaw: string, toRaw: string) {
  const from = normalizeUnit(fromRaw);
  const to = normalizeUnit(toRaw);

  if (['c', 'f', 'k'].includes(from) && ['c', 'f', 'k'].includes(to)) {
    let celsius = value;
    if (from === 'f') celsius = ((value - 32) * 5) / 9;
    else if (from === 'k') celsius = value - 273.15;

    let result = celsius;
    if (to === 'f') result = (celsius * 9) / 5 + 32;
    else if (to === 'k') result = celsius + 273.15;

    return {
      input: { value, unit: fromRaw },
      output: { value: Number(result.toFixed(6)), unit: toRaw },
      category: 'temperature',
    };
  }

  for (const [category, group] of Object.entries(UNIT_GROUPS)) {
    if (from in group.toBase && to in group.toBase) {
      const baseValue = value * group.toBase[from];
      const converted = baseValue / group.toBase[to];
      return {
        input: { value, unit: fromRaw },
        output: { value: Number(converted.toPrecision(10)), unit: toRaw },
        category,
      };
    }
  }

  throw new Error(`Cannot convert from "${fromRaw}" to "${toRaw}". Supported categories: length, mass, volume, temperature, speed, time, data.`);
}

// ---------- Function Tool Definitions ----------

export const CUSTOM_TOOL_DECLARATIONS: Record<Exclude<ToolId, 'web_search' | 'url_reader'>, ToolDeclaration> = {
  calculator: {
    type: 'function',
    name: 'calculator',
    description:
      'Safely evaluate mathematical expressions including arithmetic, exponents (^), parentheses, constants (pi, e), and functions (sqrt, abs, round, floor, ceil, sin, cos, tan, log, log10, exp, pow, min, max). Use this for any exact numeric calculation.',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'The math expression to evaluate, e.g. "12500 * (1 + 0.065)^8" or "sqrt(144) + log10(1000)".',
        },
      },
      required: ['expression'],
    },
  },
  current_time: {
    type: 'function',
    name: 'get_current_time',
    description:
      'Get the current exact date, time, day of the week, UTC offset, and ISO timestamp for a given IANA timezone (e.g. "UTC", "America/New_York", "Asia/Tokyo", "Europe/London").',
    parameters: {
      type: 'object',
      properties: {
        timezone: {
          type: 'string',
          description: 'IANA timezone identifier. Defaults to "UTC".',
        },
      },
    },
  },
  unit_converter: {
    type: 'function',
    name: 'convert_units',
    description:
      'Convert numeric values between compatible units across length (mm, cm, m, km, in, ft, yd, mi, nmi), mass (mg, g, kg, t, oz, lb, st), volume (ml, l, tsp, tbsp, cup, pt, qt, gal, floz), temperature (C, F, K), speed (m/s, km/h, mph, kn, ft/s), time (ms, s, min, h, d, wk, yr), and data (B, KB, MB, GB, TB, KiB, MiB, GiB, TiB).',
    parameters: {
      type: 'object',
      properties: {
        value: { type: 'number', description: 'The numeric value to convert.' },
        from_unit: { type: 'string', description: 'Source unit, e.g. "km/h", "lb", "C".' },
        to_unit: { type: 'string', description: 'Target unit, e.g. "mph", "kg", "F".' },
      },
      required: ['value', 'from_unit', 'to_unit'],
    },
  },
  scratchpad: {
    type: 'function',
    name: 'scratchpad',
    description:
      'Read, save, update, list, or delete persistent notes in the user\'s workspace scratchpad. Use this when the user asks you to remember something, save results, or review stored notes.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'read', 'save', 'delete'],
          description: 'Operation to perform on the scratchpad notes.',
        },
        title: {
          type: 'string',
          description: 'Short title for the note (required for read, save, delete).',
        },
        content: {
          type: 'string',
          description: 'Body content of the note (required for save).',
        },
      },
      required: ['action'],
    },
  },
  text_inspector: {
    type: 'function',
    name: 'inspect_text',
    description:
      'Analyze a text snippet for exact counts (words, characters, sentences, paragraphs, estimated reading time, top frequent words) or validate and format JSON.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['stats', 'json_validate'],
          description: 'Analysis mode: "stats" for prose metrics, or "json_validate" to check/format JSON.',
        },
        text: {
          type: 'string',
          description: 'The text or JSON string to inspect.',
        },
      },
      required: ['mode', 'text'],
    },
  },
};

export function buildToolsList(
  enabledTools: ToolId[]
): Array<{ type: 'google_search' } | { type: 'url_context' } | ToolDeclaration> {
  const unique = Array.from(new Set(enabledTools));
  const result: Array<{ type: 'google_search' } | { type: 'url_context' } | ToolDeclaration> = [];

  if (unique.includes('web_search')) {
    result.push({ type: 'google_search' });
  }
  if (unique.includes('url_reader')) {
    result.push({ type: 'url_context' });
  }

  for (const id of unique) {
    if (id !== 'web_search' && id !== 'url_reader' && id in CUSTOM_TOOL_DECLARATIONS) {
      result.push(CUSTOM_TOOL_DECLARATIONS[id]);
    }
  }

  return result;
}

export async function executeCustomTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<Record<string, unknown>> {
  try {
    switch (name) {
      case 'calculator': {
        const expression = typeof args.expression === 'string' ? args.expression : '';
        const value = evaluateMathExpression(expression);
        return {
          ok: true,
          expression,
          result: value,
          formatted: Number.isInteger(value)
            ? value.toLocaleString('en-US')
            : value.toLocaleString('en-US', { maximumFractionDigits: 8 }),
        };
      }

      case 'get_current_time': {
        const timezone =
          typeof args.timezone === 'string' && args.timezone.trim() ? args.timezone.trim() : 'UTC';
        const now = new Date();
        let formattedDate = '';
        let offset = '';
        try {
          formattedDate = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
            timeZoneName: 'shortOffset',
          }).format(now);

          const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            timeZoneName: 'longOffset',
          }).formatToParts(now);
          offset = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
        } catch {
          return { ok: false, error: `Invalid IANA timezone: "${timezone}"` };
        }
        return {
          ok: true,
          timezone,
          formatted: formattedDate,
          utcOffset: offset,
          isoUtc: now.toISOString(),
          unixSeconds: Math.floor(now.getTime() / 1000),
        };
      }

      case 'convert_units': {
        const value = Number(args.value);
        const fromUnit = typeof args.from_unit === 'string' ? args.from_unit : '';
        const toUnit = typeof args.to_unit === 'string' ? args.to_unit : '';
        if (!Number.isFinite(value)) {
          return { ok: false, error: 'Value must be a valid finite number.' };
        }
        return { ok: true, ...convertUnits(value, fromUnit, toUnit) };
      }

      case 'scratchpad': {
        const action = typeof args.action === 'string' ? args.action : '';
        const title = typeof args.title === 'string' ? args.title.trim() : '';
        const content = typeof args.content === 'string' ? args.content : '';

        if (action === 'list') {
          return {
            ok: true,
            count: ctx.notes.length,
            notes: ctx.notes.map((n) => ({
              id: n.id,
              title: n.title,
              preview: n.content.slice(0, 120),
              updatedAt: n.updatedAt,
            })),
          };
        }

        if (action === 'read') {
          if (!title) return { ok: false, error: 'Note title is required.' };
          const found = ctx.notes.find((n) => n.title.toLowerCase() === title.toLowerCase());
          if (!found) return { ok: false, error: `No note found with title "${title}".` };
          return { ok: true, note: found };
        }

        if (action === 'save') {
          if (!title) return { ok: false, error: 'Note title is required.' };
          const nowIso = new Date().toISOString();
          const existingIdx = ctx.notes.findIndex(
            (n) => n.title.toLowerCase() === title.toLowerCase()
          );
          let nextNotes: AgentNote[];
          let savedNote: AgentNote;
          if (existingIdx >= 0) {
            savedNote = {
              ...ctx.notes[existingIdx],
              title,
              content,
              updatedAt: nowIso,
            };
            nextNotes = [...ctx.notes];
            nextNotes[existingIdx] = savedNote;
          } else {
            savedNote = {
              id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              title,
              content,
              updatedAt: nowIso,
            };
            nextNotes = [savedNote, ...ctx.notes];
          }
          ctx.onNotesChange(nextNotes);
          return {
            ok: true,
            action: existingIdx >= 0 ? 'updated' : 'created',
            note: savedNote,
          };
        }

        if (action === 'delete') {
          if (!title) return { ok: false, error: 'Note title is required.' };
          const nextNotes = ctx.notes.filter((n) => n.title.toLowerCase() !== title.toLowerCase());
          if (nextNotes.length === ctx.notes.length) {
            return { ok: false, error: `No note found with title "${title}".` };
          }
          ctx.onNotesChange(nextNotes);
          return { ok: true, deleted: title, remainingCount: nextNotes.length };
        }

        return { ok: false, error: `Unsupported scratchpad action: "${action}".` };
      }

      case 'inspect_text': {
        const mode = typeof args.mode === 'string' ? args.mode : 'stats';
        const text = typeof args.text === 'string' ? args.text : '';
        if (mode === 'json_validate') {
          try {
            const parsed = JSON.parse(text);
            const pretty = JSON.stringify(parsed, null, 2);
            return {
              ok: true,
              valid: true,
              type: Array.isArray(parsed) ? 'array' : typeof parsed,
              keys:
                parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                  ? Object.keys(parsed)
                  : undefined,
              length: Array.isArray(parsed) ? parsed.length : undefined,
              formatted: pretty.length > 4000 ? `${pretty.slice(0, 4000)}\n... (truncated)` : pretty,
            };
          } catch (err) {
            return {
              ok: true,
              valid: false,
              error: err instanceof Error ? err.message : 'Invalid JSON syntax',
            };
          }
        }

        const words = text.trim() ? text.trim().split(/\s+/) : [];
        const chars = text.length;
        const charsNoSpaces = text.replace(/\s/g, '').length;
        const sentences = text
          .split(/[.!?]+/)
          .map((s) => s.trim())
          .filter(Boolean).length;
        const paragraphs = text
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean).length;
        const readTimeMinutes = Number((words.length / 225).toFixed(2));

        const stopWords = new Set([
          'the', 'and', 'for', 'that', 'this', 'with', 'are', 'was', 'were', 'from', 'have', 'has',
          'had', 'not', 'but', 'you', 'your', 'can', 'will', 'would', 'about', 'into', 'more', 'its',
          'they', 'their', 'what', 'when', 'where', 'which', 'also', 'been', 'being', 'than', 'then',
        ]);
        const freq = new Map<string, number>();
        for (const w of words) {
          const clean = w.toLowerCase().replace(/[^a-z0-9'-]/g, '');
          if (clean.length < 3 || stopWords.has(clean)) continue;
          freq.set(clean, (freq.get(clean) ?? 0) + 1);
        }
        const topKeywords = Array.from(freq.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([word, count]) => ({ word, count }));

        return {
          ok: true,
          words: words.length,
          characters: chars,
          charactersNoSpaces: charsNoSpaces,
          sentences,
          paragraphs: paragraphs || (text.trim() ? 1 : 0),
          estimatedReadingMinutes: readTimeMinutes,
          topKeywords,
        };
      }

      default:
        return { ok: false, error: `Unknown tool: "${name}"` };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
