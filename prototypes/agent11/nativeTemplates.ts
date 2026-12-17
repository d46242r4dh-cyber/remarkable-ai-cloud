// EXPERIMENTAL — Agent 11 templates on the native route. NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins.
//
// On the PDF route the bridge had to find and mask printed template ink (blocked: TF-1..TF-3). On the native route
// printed template ink is NOT in the .rm strokes (community evidence; acceptance check A10), so nothing is masked.
// A bridge template is identified instead by the document's imported PDF: its SHA-256 must equal the hash the bridge
// recorded when it generated the template, and each page's `redir` names the template page it shows. Built-in tablet
// templates are reported by name only. Nothing here reads or removes student ink.
//
// Geometry: how the tablet fits an imported PDF page into the 1404 × 1872 frame is UNVERIFIED (acceptance A14).
// Regions are mapped under the stated assumption 'assumed-fit-width' and must not be used for activation.

import { fail } from './common.ts';
import { AGENT2_RENDERER_LIMITS, type TemplateDoc3, type TemplatePage3 } from './templatesV3.ts';
import type { NativeDocument } from './nativeDocument.ts';
import type { PageFrame } from './nativeNotebook.ts';

export interface RegisteredTemplate {
  /** SHA-256 of the exact PDF bytes the bridge produced for this template (recorded at generation time). */
  readonly pdfSha256: string;
  readonly template: TemplateDoc3;
}
export type NativeTemplateMatch =
  | { readonly index: number; readonly kind: 'bridge'; readonly page: TemplatePage3; readonly basis: 'background-pdf-sha256+redir' }
  | { readonly index: number; readonly kind: 'built-in'; readonly name: string }
  | { readonly index: number; readonly kind: 'none'; readonly reason: 'no-template' | 'unregistered-pdf' | 'inserted-page' | 'page-out-of-range' };

const HEX64 = /^[0-9a-f]{64}$/;

export function identifyNativeTemplates(doc: NativeDocument, registry: readonly RegisteredTemplate[]): NativeTemplateMatch[] {
  if (!Array.isArray(registry) || registry.some((r) => !HEX64.test(r?.pdfSha256 ?? ''))) fail('INVALID_INPUT', 'template registry');
  const reg = doc.backgroundPdfSha256 === null ? undefined : registry.find((r) => r.pdfSha256 === doc.backgroundPdfSha256);
  return doc.pages.map((p): NativeTemplateMatch => {
    if (doc.backgroundPdfSha256 !== null) {
      if (reg === undefined) return Object.freeze({ index: p.index, kind: 'none' as const, reason: 'unregistered-pdf' as const });
      if (p.sourcePdfPage === null) return Object.freeze({ index: p.index, kind: 'none' as const, reason: 'inserted-page' as const });
      const page = reg.template.pages[p.sourcePdfPage];
      if (page === undefined) return Object.freeze({ index: p.index, kind: 'none' as const, reason: 'page-out-of-range' as const });
      return Object.freeze({ index: p.index, kind: 'bridge' as const, page, basis: 'background-pdf-sha256+redir' as const });
    }
    if (p.template !== null && p.template !== '' && p.template !== 'Blank') return Object.freeze({ index: p.index, kind: 'built-in' as const, name: p.template });
    return Object.freeze({ index: p.index, kind: 'none' as const, reason: 'no-template' as const });
  });
}

/** Template regions in native page points under the fit-width assumption (UNVERIFIED; never for activation). */
export function templateRegionsOnNativePage(page: TemplatePage3, frame: PageFrame): { readonly geometry: 'assumed-fit-width'; readonly regions: readonly { readonly role: string; readonly label: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }[] } {
  const s = frame.widthPt / AGENT2_RENDERER_LIMITS.width;
  return Object.freeze({ geometry: 'assumed-fit-width' as const, regions: Object.freeze(page.regions.map((r) => Object.freeze({ role: r.role, label: r.label, x: r.x * s, y: r.y * s, width: r.w * s, height: r.h * s }))) });
}
