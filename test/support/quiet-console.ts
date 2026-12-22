import { LoggerService } from '../../src/common/infrastructure/logging/logger.service';

// Expected 401/403 responses log errors, and the app prints a banner on every
// boot. Keep test output readable unless E2E_VERBOSE=true.
if (process.env.E2E_VERBOSE !== 'true') {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  for (const method of ['log', 'error', 'warn', 'debug', 'verbose'] as const) {
    jest.spyOn(LoggerService.prototype, method).mockImplementation(() => undefined);
  }
}
