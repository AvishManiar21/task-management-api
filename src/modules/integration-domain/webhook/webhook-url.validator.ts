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
    const h = ipv6Hextets(address);
    if (!h) return false;
    const zeros = (from: number, to: number) => h.slice(from, to).every((x) => x === 0);
    const embedded = () => isPublicIPv4(`${h[6] >> 8}.${h[6] & 255}.${h[7] >> 8}.${h[7] & 255}`);

    // ::/96 holds the unspecified and loopback addresses and the deprecated
    // IPv4-compatible form (::a.b.c.d); none is a legitimate webhook target.
    if (zeros(0, 6)) return false;
    // IPv4-mapped (::ffff:a.b.c.d), SIIT (::ffff:0:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d)
    // carry an IPv4 address in the last 32 bits, written dotted or in hex
    // (URL parsing turns [::ffff:127.0.0.1] into [::ffff:7f00:1]): judge that address.
    if (zeros(0, 5) && h[5] === 0xffff) return embedded();
    if (zeros(0, 4) && h[4] === 0xffff && h[5] === 0) return embedded();
    if (h[0] === 0x64 && h[1] === 0xff9b && zeros(2, 6)) return embedded();

    const first = h[0];
    if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (first === 0x2001 && h[1] === 0x0db8) return false; // 2001:db8::/32 documentation
    return true;
  }
  return false;
}

/** The eight 16-bit groups of an IPv6 address, or null if it cannot be parsed. */
function ipv6Hextets(address: string): number[] | null {
  let text = address.toLowerCase().split('%')[0]; // drop a zone id
  const dotted = text.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number);
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  const values = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return values.some(Number.isNaN) ? null : values;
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
