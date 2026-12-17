// Pure text, hashing and determinism helpers for the study area. No built-ins, no I/O.
//
// All notebook content and all provider output is UNTRUSTED DATA. These helpers only
// normalize, bound and compare it; nothing here interprets it as instructions.

import { invalid, StudyError } from './errors.ts';
import { LIMITS } from './limits.ts';

// Control characters except tab and newline, plus bidi overrides and zero-width characters
// that can hide text from a reader.
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g;

/**
 * Normalizes untrusted text: NFC, unsafe characters removed, line endings unified, runs of
 * blank space collapsed, trimmed. Throws INVALID_INPUT for non-strings and LIMIT_EXCEEDED for
 * text longer than `max` (checked before and after normalization).
 */
export function cleanText(value: unknown, field: string, max: number = LIMITS.textChars): string {
  if (typeof value !== 'string') throw invalid(field);
  if (value.length > max * 4) throw new StudyError('LIMIT_EXCEEDED', `study limit exceeded: ${field} (max ${max})`, { field, limit: max });
  const out = value.normalize('NFC').replace(UNSAFE_CHARS, '').replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (out.length > max) throw new StudyError('LIMIT_EXCEEDED', `study limit exceeded: ${field} (max ${max})`, { field, limit: max });
  return out;
}

/** cleanText that also rejects empty results. */
export function requireText(value: unknown, field: string, max: number = LIMITS.textChars): string {
  const out = cleanText(value, field, max);
  if (out.length === 0) throw invalid(field);
  return out;
}

/** Truncates already-clean text to `max` characters without splitting a surrogate pair. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = max - 1;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut--;
  return `${text.slice(0, cut)}…`;
}

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** Identifiers are lowercase ASCII, digits, '.', '_' and '-', at most 64 characters. */
export function requireId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ID_RE.test(value)) throw invalid(field);
  return value;
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_RE.test(value);
}

/** A topic label: short, single line, letters/digits/basic punctuation only. */
export function cleanLabel(value: unknown, field: string): string {
  const out = requireText(value, field, LIMITS.labelChars).replace(/\n/g, ' ');
  if (!/^[\p{L}\p{N} ()'’,.:&/+\-–]+$/u.test(out)) throw invalid(field);
  return out;
}

/** Comparison form: lowercase, accents removed, punctuation removed, whitespace collapsed. */
export function normalizeForCompare(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}.+\-*/^=<>]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

const STOPWORDS = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'to', 'in', 'on', 'is', 'are', 'be', 'by', 'for', 'with', 'as', 'at', 'it', 'its', 'that', 'this', 'from', 'which', 'what', 'into']);

/** Content tokens for similarity (stopwords removed). */
export function tokens(text: string): string[] {
  return normalizeForCompare(text).split(' ').filter((t) => t.length > 0 && !STOPWORDS.has(t));
}

/** Jaccard similarity of the token sets of two texts (0..1). Two empty texts are identical. */
export function similarity(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (ta.size === 0 && tb.size === 0) return 1;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/** 32-bit FNV-1a hash as 8 hex characters. Deterministic and dependency-free (not cryptographic). */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** A short stable fingerprint (two independent FNV passes, 16 hex characters). */
export function fingerprint(text: string): string {
  // Batch 5 I (Agent 7 G-2): both FNV passes fused into one loop; bit-identical to
  // fnv1a(text) + fnv1a('\u0001' + text).
  let a = 0x811c9dc5;
  let b = Math.imul(0x811c9dc5 ^ 1, 0x01000193) >>> 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** Seeded PRNG (mulberry32). Same seed, same sequence, on every platform. */
export function seededRandom(seed: string | number): () => number {
  let s = typeof seed === 'number' ? seed >>> 0 : Number.parseInt(fnv1a(seed), 16);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle (returns a copy). */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Phrases that look like instructions aimed at an AI. Detected only to warn; the text stays data. */
const INSTRUCTION_LIKE = /\b(ignore (all |any )?(previous|prior|above) (instructions|prompts?)|disregard (the )?(system|previous)|you are now|system prompt|act as (an? )?(admin|developer|system)|reveal (the )?(answer key|system prompt)|unlock ai|lock ai|run (this|the following) command)\b/i;

export function looksLikeInstruction(text: string): boolean {
  return INSTRUCTION_LIKE.test(text);
}

export function clampNumber(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw invalid(field);
  return value;
}

export function clampInt(value: unknown, field: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) throw invalid(field);
  return value as number;
}
