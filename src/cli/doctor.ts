// `bridge doctor`: environment check plus read-only tablet connectivity check.
//
// PRIVACY: output contains counts, status codes, timings and RECOGNIZED schema
// field names only. Document names and other notebook content are never printed
// or stored. Unexpected (non-BridgeError) failures are reported with a fixed
// generic message: their raw text is never printed, because it is not
// guaranteed to be free of response content. Route checks report fixed check
// names only: never addresses, adapter names or raw Windows output.

import { freemem, totalmem } from 'node:os';
import { isBridgeError } from '../errors.ts';
import type { BridgeError, DetailValue } from '../errors.ts';
import type { ListingResult, UsbWebClient } from '../device/usbWebClient.ts';

export const EXIT = Object.freeze({
  OK: 0,
  INTERNAL: 1,
  UNAVAILABLE: 2,
  INVALID_RESPONSE: 3,
  POLICY: 4,
});

export interface DoctorOptions {
  json?: boolean;
}

const HINTS: Readonly<Record<string, string>> = Object.freeze({
  USB_NOT_CONNECTED:
    'Connect the USB cable, then wake and unlock the tablet. Nothing was sent over any network.',
  ROUTE_REJECTED:
    'The route to the tablet does not go directly through its USB connection (another adapter, VPN, gateway or a non-default Windows network setting is involved). Nothing was sent.',
  ROUTE_UNVERIFIED:
    'The USB route could not be checked (Windows PowerShell may be unavailable or blocked). Nothing was sent.',
  CONNECTION_REFUSED:
    'The tablet is connected but its USB web interface refused the connection. This happens when the web interface is switched off, and was also observed while the tablet was locked and for a while after unlocking; the two cannot be told apart. Unlock the tablet and check that the USB web interface is on (Settings > Storage; wording may vary by firmware). In one manual test it became available again about 1-3 minutes after unlocking; this is an estimate from a single observation, not guaranteed behaviour.',
  USB_CONNECTION_LOST:
    'The USB connection disappeared during the request. Check the cable and try again.',
  UNAVAILABLE:
    'The connection to the tablet failed. Check the cable, wake and unlock the tablet, and try again.',
  TIMEOUT:
    'The tablet did not answer in time although its USB connection is present. Wake and unlock it and try again.',
  HTTP_ERROR: 'The tablet answered with an error status. Try again after waking the tablet.',
  REDIRECT_REJECTED: 'The tablet tried to redirect the request. Redirects are never followed.',
  MALFORMED_JSON: 'The listing was not valid JSON. The firmware response format may have changed.',
  UNEXPECTED_STRUCTURE:
    'The listing structure was not recognized. The firmware format may differ from the documented one; see the field names above.',
  UNEXPECTED_CONTENT_TYPE:
    'The tablet answered with a non-JSON content type. Something other than the USB web interface may be answering at this address.',
  TOO_LARGE: 'The listing exceeded the size limit and was discarded.',
  POLICY_VIOLATION: 'The request was blocked by the network policy before anything was sent.',
});

/** Fixed text used for every unexpected failure; the original error is discarded. */
export const GENERIC_INTERNAL_MESSAGE = 'Unexpected internal error (details withheld to protect privacy)';

function exitFor(error: BridgeError): number {
  switch (error.code) {
    case 'USB_NOT_CONNECTED':
    case 'CONNECTION_REFUSED':
    case 'USB_CONNECTION_LOST':
    case 'UNAVAILABLE':
    case 'TIMEOUT':
      return EXIT.UNAVAILABLE;
    case 'POLICY_VIOLATION':
    case 'ROUTE_REJECTED':
    case 'ROUTE_UNVERIFIED':
      return EXIT.POLICY;
    default:
      return EXIT.INVALID_RESPONSE;
  }
}

function environment() {
  return {
    node: process.version,
    typescript: String((process.features as { typescript?: unknown }).typescript ?? 'unknown'),
    freeRamMb: Math.round(freemem() / 1024 / 1024),
    totalRamMb: Math.round(totalmem() / 1024 / 1024),
  };
}

function formatDetail(value: DetailValue): string {
  return Array.isArray(value) ? (value.length === 0 ? '(none)' : value.join(', ')) : String(value);
}

export async function runDoctor(
  client: UsbWebClient,
  options: DoctorOptions = {},
  out: (line: string) => void = (line) => console.log(line),
): Promise<number> {
  const env = environment();
  let result: ListingResult | undefined;
  let failure: BridgeError | undefined;
  let internal = false;

  try {
    result = await client.listRoot();
  } catch (err) {
    if (isBridgeError(err)) failure = err;
    else internal = true; // raw error deliberately discarded
  }

  const exitCode = result
    ? EXIT.OK
    : failure
      ? exitFor(failure)
      : EXIT.INTERNAL;

  if (options.json) {
    const payload: Record<string, unknown> = {
      ok: exitCode === EXIT.OK,
      exitCode,
      code: result ? 'OK' : failure ? failure.code : 'INTERNAL',
      environment: env,
      target: `GET ${client.target}`,
    };
    if (result) {
      payload.listing = {
        entryCount: result.summary.entryCount,
        folders: result.summary.folders,
        documents: result.summary.documents,
        other: result.summary.other,
        fieldNames: result.summary.fieldNames,
        unknownFieldCount: result.summary.unknownFieldCount,
        bytes: result.bytes,
        durationMs: result.durationMs,
        routeCheck: { verified: true, durationMs: result.routeCheckMs },
        contentType: result.contentType,
        contentTypeCheck: result.contentTypeCheck,
      };
    } else if (failure) {
      payload.message = failure.message;
      payload.details = failure.details;
    } else if (internal) {
      payload.message = GENERIC_INTERNAL_MESSAGE;
    }
    out(JSON.stringify(payload, null, 2));
    return exitCode;
  }

  const row = (label: string, value: string) => out(`  ${label.padEnd(14)} ${value}`);
  out('reMarkable AI Bridge - doctor (Stage 1B, read-only)');
  row('Node.js', `${env.node} (TypeScript: ${env.typescript})`);
  row('Free RAM', `${env.freeRamMb} MB of ${env.totalRamMb} MB`);
  row('Target', `GET ${client.target}`);

  if (result) {
    const s = result.summary;
    row('Result', 'OK - tablet reachable, listing valid');
    row('USB route', `verified (direct USB link, ${result.routeCheckMs} ms)`);
    row('Entries', `${s.entryCount} (folders ${s.folders}, documents ${s.documents}, other ${s.other})`);
    row('Response', `${result.bytes} bytes in ${result.durationMs} ms (${result.contentType ?? 'no content-type'})`);
    row('Fields seen', s.fieldNames.length > 0 ? s.fieldNames.join(', ') : '(none)');
    row('Other fields', `${s.unknownFieldCount} unrecognized (names withheld)`);
    if (result.contentTypeCheck !== 'json') {
      row('Note', `Content type tolerated (${result.contentTypeCheck}); please record this for the firmware notes.`);
    }
    row('Privacy', 'Document names are not displayed or stored.');
  } else if (failure) {
    row('Result', `${failure.code} - ${failure.message}`);
    for (const [key, value] of Object.entries(failure.details)) {
      if (key === 'reason') continue;
      row(key, formatDetail(value));
    }
    const hint = HINTS[failure.code];
    if (hint) row('Hint', hint);
  } else if (internal) {
    row('Result', `INTERNAL - ${GENERIC_INTERNAL_MESSAGE}`);
  }
  return exitCode;
}
