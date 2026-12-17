// reMarkable AI Bridge command-line entry point.
// Usage: node src/cli/bridge.ts <command> [options]
//
// ISOLATION: the command line always uses the production client
// (createUsbWebClient, bound to the production network policy). No option,
// argument or environment variable can select the loopback test policy; only
// code that calls the main function directly can pass a different client factory, and the
// entry point below never does. Stage 1C-6: list, export and experiment are
// dispatched to commands.ts with the production services (production client,
// stage-gated physical experiments, disabled production storage); test
// services can likewise only be passed by code that calls main directly.

import { parseArgs } from 'node:util';
import { createUsbWebClient } from '../device/usbWebClient.ts';
import type { ClientOptions, UsbWebClient } from '../device/usbWebClient.ts';
import { EXIT, GENERIC_INTERNAL_MESSAGE, runDoctor } from './doctor.ts';
import { COMMAND_NAMES, productionServices, runCommand } from './commands.ts';
import type { CliServices, CommandName } from './commands.ts';

export type ClientFactory = (options: ClientOptions) => UsbWebClient;

export const DEFAULT_CLIENT_FACTORY: ClientFactory = createUsbWebClient;

export const USAGE = `Usage: node src/cli/bridge.ts <command> [options]

Commands:
  doctor              Check the environment and read-only tablet connectivity
  list                List the tablet root (counts only by default); see list --help
  export              Export one allowlisted notebook as a PDF snapshot (not
                      enabled yet); see export --help
  experiment          Run one approved, confirmed endpoint experiment (physical
                      experiments not enabled yet); see experiment --help

Options (doctor):
  --json              Machine-readable output
  --timeout <ms>      HTTP request timeout in milliseconds, 1000-30000 (default 5000).
                      The USB route check runs first with its own limits (about
                      2 s normally, at most about 12 s) and cleanup adds a little,
                      so the whole command can take longer than this timeout.
  -h, --help          Show this help

Exit codes: 0 ok, 1 usage/internal error, 2 tablet unavailable or timed out,
            3 invalid response, 4 blocked by network policy or a stage gate,
            5 refused by a selection, export, storage or configuration rule
            (nothing published), 6 stopped by Ctrl+C or the 300 s command deadline`;

export async function main(
  argv: readonly string[],
  out: (line: string) => void = (line) => console.log(line),
  err: (line: string) => void = (line) => console.error(line),
  clientFactory: ClientFactory = DEFAULT_CLIENT_FACTORY,
  services?: CliServices,
): Promise<number> {
  const command = argv[0];
  if (typeof command === 'string' && (COMMAND_NAMES as readonly string[]).includes(command)) {
    return runCommand(command as CommandName, argv.slice(1), services ?? productionServices(out, err, clientFactory));
  }
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        json: { type: 'boolean' },
        timeout: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (e) {
    err(`Error: ${(e as Error).message}`);
    err(USAGE);
    return EXIT.INTERNAL;
  }

  const { values, positionals } = parsed;
  if (values.help) {
    out(USAGE);
    return EXIT.OK;
  }
  if (positionals.length !== 1 || positionals[0] !== 'doctor') {
    err(positionals.length === 0 ? 'Error: no command given' : `Error: unknown command`);
    err(USAGE);
    return EXIT.INTERNAL;
  }

  let timeoutMs: number | undefined;
  if (values.timeout !== undefined) {
    timeoutMs = Number(values.timeout);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30_000) {
      err('Error: --timeout must be an integer between 1000 and 30000');
      return EXIT.INTERNAL;
    }
  }

  try {
    const client = clientFactory({ timeoutMs });
    return await runDoctor(client, { json: values.json === true }, out);
  } catch {
    // Raw error deliberately discarded (see doctor.ts PRIVACY note).
    err(`Error: ${GENERIC_INTERNAL_MESSAGE}`);
    return EXIT.INTERNAL;
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch {
    console.error(`Error: ${GENERIC_INTERNAL_MESSAGE}`);
    process.exitCode = EXIT.INTERNAL;
  }
}
