import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { exportJWK, generateKeyPair, JWK, KeyLike, SignJWT } from 'jose';

export interface MintOptions {
  scope?: string;
  issuer?: string;
  audience?: string;
  /** Seconds until expiry; negative for an expired token */
  expiresIn?: number;
  /** Sign with a key the API does not trust */
  untrusted?: boolean;
}

/**
 * Stand-in for the Auth0 tenant: serves a JWKS from a local HTTP server and
 * signs RS256 tokens with the matching private key.
 */
export class TestIdp {
  private server?: Server;
  private privateKey!: KeyLike;
  private untrustedKey!: KeyLike;
  private jwk!: JWK;
  jwksRequests = 0;

  constructor(
    readonly issuer: string,
    readonly audience: string,
  ) {}

  async start(): Promise<string> {
    const pair = await generateKeyPair('RS256');
    this.privateKey = pair.privateKey;
    this.untrustedKey = (await generateKeyPair('RS256')).privateKey;
    this.jwk = { ...(await exportJWK(pair.publicKey)), kid: 'e2e-key', alg: 'RS256', use: 'sig' };

    this.server = createServer((req, res) => {
      if (req.url === '/.well-known/jwks.json') {
        this.jwksRequests++;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ keys: [this.jwk] }));
        return;
      }
      res.statusCode = 404;
      res.end();
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}/.well-known/jwks.json`;
  }

  async stop(): Promise<void> {
    if (this.server) {
      this.server.closeAllConnections();
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    }
  }

  mint(sub: string, options: MintOptions = {}): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ scope: options.scope ?? '' })
      .setProtectedHeader({ alg: 'RS256', kid: 'e2e-key' })
      .setSubject(sub)
      .setIssuedAt(now - 60)
      .setExpirationTime(now + (options.expiresIn ?? 3600))
      .setIssuer(options.issuer ?? this.issuer)
      .setAudience(options.audience ?? this.audience)
      .sign(options.untrusted ? this.untrustedKey : this.privateKey);
  }
}
