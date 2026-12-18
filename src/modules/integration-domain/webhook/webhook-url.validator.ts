import { BadRequestException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { isIP } from 'net';

/**
 * Guards webhook targets against server-side request forgery.
 *
 * A webhook URL must be HTTPS and every address its host resolves to must be
 * publicly routable. Checked when a subscription is saved and again right
 * before each delivery, so a DNS record changed afterwards (rebinding) cannot
 * point deliveries at internal services.
 *
 * WEBHOOK_ALLOW_PRIVATE_URLS=true lifts the address check for local testing;
 * it is ignored when NODE_ENV=production.
 */
export async function assertSafeWebhookUrl(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Webhook URL is not a valid URL');
  }

  if (url.protocol !== 'https:') {
    throw new BadRequestException('Webhook URL must be HTTPS');
  }
  if (url.username || url.password) {
    throw new BadRequestException('Webhook URL must not contain credentials');
  }

  if (privateTargetsAllowed()) {
    return;
  }

  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new BadRequestException('Webhook URL must point to a public host');
  }

  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    try {
      addresses = (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address);
    } catch {
      throw new BadRequestException(`Webhook host ${host} could not be resolved`);
    }
  }

  const blocked = addresses.find((address) => !isPublicAddress(address));
  if (blocked) {
    throw new BadRequestException('Webhook URL must point to a public address');
  }
}

function privateTargetsAllowed(): boolean {
  return process.env.WEBHOOK_ALLOW_PRIVATE_URLS === 'true' && process.env.NODE_ENV !== 'production';
}

/** True only for globally routable unicast addresses. */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    return isPublicIPv4(address);
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    // IPv4-mapped / translated forms: judge the embedded IPv4 address
    const mapped = lower.match(/^(?:::ffff:|::ffff:0:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) {
      return isPublicIPv4(mapped[1]);
    }
    if (lower === '::' || lower === '::1') return false; // unspecified, loopback
    const first = parseInt(lower.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (lower.startsWith('2001:db8')) return false; // documentation
    return true;
  }
  return false;
}

function isPublicIPv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127) return false; // this network, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 168) return false; // private
  if (a === 192 && b === 0) return false; // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}
