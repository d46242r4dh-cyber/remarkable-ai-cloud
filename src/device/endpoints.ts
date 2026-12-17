// Endpoint allowlist for the reMarkable USB web interface.
//
// Stage 1B production access is unchanged: the only production endpoint is the
// root document listing (ENDPOINTS.listRoot, PRODUCTION_POLICY).
//
// Stage 1C (STAGE-1C-TECHNICAL-PLAN.md §4) adds exact path TEMPLATES. Besides
// the root listing they are CANDIDATES: unverified on the current firmware, not
// permitted by the production policy, and usable only by an experiment policy
// that names exactly one of them (or by synthetic test policies). Both possible
// nested-listing forms exist here only so that each can be tested in isolation;
// no policy may permit both. Upload, delete and any modifying operation remain
// impossible to express.
//
// Requests are built only from a template name plus a validated DocumentId
// token; tablet-supplied names, arbitrary URLs and arbitrary paths never enter
// path construction. The download filename segment is a fixed constant.

import { BridgeError } from '../errors.ts';
import { documentIdValue, isDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';

export interface Endpoint {
  readonly method: 'GET';
  readonly path: string;
}

export const ENDPOINTS = Object.freeze({
  listRoot: Object.freeze({ method: 'GET', path: '/documents/' }) as Endpoint,
});

export type EndpointName = keyof typeof ENDPOINTS;

/** Fixed filename segment of the candidate PDF download path (Stage 0A manual observation). */
export const DOWNLOAD_FILENAME_PLACEHOLDER = 'placeholder';

export type TemplateName =
  | 'listRoot'
  | 'listFolderCandidateNoSlash'
  | 'listFolderCandidateTrailingSlash'
  | 'downloadPdfCandidate'
  | 'downloadRmdocCandidate';

/** The download templates. Each download experiment names exactly one. */
export type DownloadTemplate = 'downloadPdfCandidate' | 'downloadRmdocCandidate';

export function isDownloadTemplate(value: unknown): value is DownloadTemplate {
  return value === 'downloadPdfCandidate' || value === 'downloadRmdocCandidate';
}

interface TemplateDefinition {
  readonly needsId: boolean;
  /** Builds the exact path from an already validated identifier string. */
  readonly build: (id: string) => string;
  /** Exact full-path pattern; group 1 is the identifier where present. */
  readonly pattern: RegExp;
}

const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';

const TEMPLATES: Readonly<Record<TemplateName, TemplateDefinition>> = Object.freeze({
  listRoot: Object.freeze({
    needsId: false,
    build: () => ENDPOINTS.listRoot.path,
    pattern: /^\/documents\/$/,
  }),
  listFolderCandidateNoSlash: Object.freeze({
    needsId: true,
    build: (id: string) => `${ENDPOINTS.listRoot.path}${id}`,
    pattern: new RegExp(`^/documents/${ID}$`),
  }),
  listFolderCandidateTrailingSlash: Object.freeze({
    needsId: true,
    build: (id: string) => `${ENDPOINTS.listRoot.path}${id}/`,
    pattern: new RegExp(`^/documents/${ID}/$`),
  }),
  downloadPdfCandidate: Object.freeze({
    needsId: true,
    build: (id: string) => `/download/${id}/${DOWNLOAD_FILENAME_PLACEHOLDER}`,
    pattern: new RegExp(`^/download/${ID}/${DOWNLOAD_FILENAME_PLACEHOLDER}$`),
  }),
  // E3e candidate, not verified on this tablet: the native notebook archive (.rmdoc). Listed
  // in community documentation of the USB web interface as GET /download/<id>/rmdoc
  // (software 3.9 and later). Fixed final segment; reachable only through a download grant.
  downloadRmdocCandidate: Object.freeze({
    needsId: true,
    build: (id: string) => `/download/${id}/rmdoc`,
    pattern: new RegExp(`^/download/${ID}/rmdoc$`),
  }),
});

export const TEMPLATE_NAMES: readonly TemplateName[] = Object.freeze(Object.keys(TEMPLATES) as TemplateName[]);

export function isTemplateName(value: unknown): value is TemplateName {
  return typeof value === 'string' && Object.hasOwn(TEMPLATES, value);
}

/** Opaque endpoint request. Obtain only through endpointRequest(). */
export interface EndpointRequest {
  readonly __endpointRequestBrand?: never;
}

interface RequestRecord {
  readonly template: TemplateName;
  readonly id: DocumentId | null;
}

const issuedRequests = new WeakMap<object, RequestRecord>();

function invalidRequest(): BridgeError {
  return new BridgeError('POLICY_VIOLATION', 'Network policy violation: invalid endpoint request', {
    reason: 'invalid endpoint request',
  });
}

/** Creates an endpoint request from a template name and, where required, a validated identifier. */
export function endpointRequest(template: TemplateName, id?: DocumentId): EndpointRequest {
  if (!isTemplateName(template)) throw invalidRequest();
  const definition = TEMPLATES[template];
  if (definition.needsId) {
    if (!isDocumentId(id)) throw invalidRequest();
  } else if (id !== undefined) {
    throw invalidRequest();
  }
  const request: EndpointRequest = Object.freeze(Object.create(null) as EndpointRequest);
  issuedRequests.set(request, Object.freeze({ template, id: definition.needsId ? id! : null }));
  return request;
}

export interface ResolvedEndpoint {
  readonly template: TemplateName;
  readonly method: 'GET';
  readonly path: string;
  readonly pattern: RegExp;
  /** Identifier string the path must contain, or null for the root listing. */
  readonly idValue: string | null;
}

/** Verifies request provenance and rebuilds its exact path. Throws for anything not issued here. */
export function resolveEndpointRequest(request: EndpointRequest): ResolvedEndpoint {
  const record = typeof request === 'object' && request !== null ? issuedRequests.get(request) : undefined;
  if (record === undefined) throw invalidRequest();
  const definition = TEMPLATES[record.template];
  const idValue = record.id === null ? null : documentIdValue(record.id);
  return Object.freeze({
    template: record.template,
    method: 'GET',
    path: definition.build(idValue ?? ''),
    pattern: definition.pattern,
    idValue,
  });
}
