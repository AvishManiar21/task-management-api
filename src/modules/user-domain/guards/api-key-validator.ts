/**
 * Contract between AuthGuard and the integration domain's ApiKeyService.
 *
 * AuthGuard resolves the validator by this token at request time, so the user
 * domain does not import the integration domain (which depends on it).
 */
export const API_KEY_VALIDATOR = 'API_KEY_VALIDATOR';

/** All issued keys start with this, e.g. tmsk_live_... or tmsk_test_... */
export const API_KEY_PREFIX = 'tmsk_';

export interface ApiKeyValidator {
  validateApiKey(plainKey: string): Promise<{ id: string; createdBy: string; permissions: string[] }>;
}

/** Shape attached to the request when it was authenticated with an API key. */
export interface RequestApiKey {
  id: string;
  permissions: string[];
}
