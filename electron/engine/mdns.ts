import dgram from 'dgram';

export interface MdnsRecord {
  ip: string;
  hostname: string;
  service?: string;
}

function decodeName(buf: Buffer, offset: number): { name: string; next: number } {
  const labels: string[] = [];
  let pos = offset;
  let jumped = false;
  let end = offset;
  let guard = 0;

  while (pos < buf.length && guard++ < 64) {
    const len = buf[pos];
    if (len === 0) {
      if (!jumped) end = pos + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) break;
      const ptr = ((len & 0x3f) << 8) | buf[pos + 1];
      if (!jumped) end = pos + 2;
      jumped = true;
      pos = ptr;
      continue;
    }
    if (len > 63 || pos + 1 + len > buf.length) break;
    labels.push(buf.subarray(pos + 1, pos + 1 + len).toString('utf8'));
    pos += 1 + len;
    if (!jumped) end = pos;
  }
  return { name: labels.join('.'), next: end };
}

function buildQuery(): Buffer {
  const header = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const labels = ['_services', '_dns-sd', '_udp', 'local'];
  const parts = labels.map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l, 'ascii')]));
  return Buffer.concat([header, ...parts, Buffer.from([0x00, 0x00, 0x0c, 0x00, 0x01])]);
}

function parseAnswers(buf: Buffer, fromIp: string): MdnsRecord[] {
  if (buf.length < 12) return [];
  const qdcount = buf.readUInt16BE(4);
  const ancount = buf.readUInt16BE(6);
  let pos = 12;
  for (let i = 0; i < qdcount; i++) {
    const q = decodeName(buf, pos);
    pos = q.next + 4;
    if (pos > buf.length) return [];
  }

  const results: MdnsRecord[] = [];
  const hostnames: string[] = [];
  const services: string[] = [];

  for (let i = 0; i < ancount; i++) {
    if (pos + 10 > buf.length) break;
    const r = decodeName(buf, pos);
    pos = r.next;
    if (pos + 10 > buf.length) break;
    const type = buf.readUInt16BE(pos);
    const rdlength = buf.readUInt16BE(pos + 8);
    pos += 10;
    if (pos + rdlength > buf.length) break;
    const data = buf.subarray(pos, pos + rdlength);
    pos += rdlength;

    if (type === 1 && rdlength === 4) {
      const ip = Array.from(data).join('.');
      if (hostnames.length) {
        for (const h of hostnames) results.push({ ip, hostname: h, service: services[0] });
      } else {
        results.push({ ip, hostname: fromIp, service: services[0] });
      }
    } else if (type === 12) {
      const ptr = decodeName(data, 0).name;
      const first = ptr.split('.')[0];
      if (first && first !== '_services') services.push(ptr);
      if (first && !first.startsWith('_')) hostnames.push(first);
    } else if (type === 33 && rdlength >= 6) {
      const target = decodeName(data, 6).name.split('.')[0];
      if (target) hostnames.push(target);
    }
  }
  return results;
}

export function discoverMdns(timeoutMs = 750): Promise<MdnsRecord[]> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const records: MdnsRecord[] = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      try { socket.close(); } catch { /* ignore */ }
      resolve(records);
    };

    socket.on('message', (buf, rinfo) => {
      try { records.push(...parseAnswers(buf, rinfo.address)); } catch { /* ignore malformed */ }
    });
    socket.on('error', finish);

    socket.bind(5353, () => {
      try {
        socket.addMembership('224.0.0.251');
        const query = buildQuery();
        socket.send(query, 5353, '224.0.0.251');
        socket.send(query, 5353, '224.0.0.251');
      } catch {
        return finish();
      }
      setTimeout(finish, timeoutMs);
    });
  });
}
