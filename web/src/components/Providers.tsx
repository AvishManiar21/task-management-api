'use client';

import { Auth0Provider, useAuth0, type AppState } from '@auth0/auth0-react';
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { createApiClient, type ApiClient } from '@/lib/api';
import { config } from '@/lib/config';

const ApiContext = createContext<ApiClient | null>(null);

export function useApi(): ApiClient {
  const client = useContext(ApiContext);
  if (!client) throw new Error('useApi must be used inside <Providers>');
  return client;
}

function ApiProvider({ children }: { children: ReactNode }) {
  const { getAccessTokenSilently, isAuthenticated } = useAuth0();
  const client = useMemo(
    () =>
      createApiClient({
        getToken: async () => {
          if (!isAuthenticated) return null;
          return (await getAccessTokenSilently({ authorizationParams: { audience: config.auth0Audience } })) ?? null;
        },
      }),
    [getAccessTokenSilently, isAuthenticated],
  );
  return <ApiContext.Provider value={client}>{children}</ApiContext.Provider>;
}

const onRedirectCallback = (appState?: AppState) => {
  const target = appState?.returnTo || '/dashboard/';
  window.location.replace(target);
};

const noopSubscribe = () => () => {};

export function Providers({ children }: { children: ReactNode }) {
  // The Auth0 SDK needs `window`, so it is only created in the browser.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => null);

  if (!origin) {
    return <ApiContext.Provider value={createApiClient()}>{children}</ApiContext.Provider>;
  }

  return (
    <Auth0Provider
      domain={config.auth0Domain}
      clientId={config.auth0ClientId}
      authorizationParams={{ redirect_uri: origin, audience: config.auth0Audience }}
      onRedirectCallback={onRedirectCallback}
    >
      <ApiProvider>{children}</ApiProvider>
    </Auth0Provider>
  );
}
