const text = new TextEncoder();
const SESSION_LIMIT = 64 * 1024;

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function bytesFromHex(value) {
  if (!/^(?:[0-9a-f]{2})+$/.test(value)) throw new Error("badCode");
  return Uint8Array.from(value.match(/../g), byte => Number.parseInt(byte, 16));
}

export async function sign(key, message) {
  return hex(await crypto.subtle.sign("HMAC", key, text.encode(message)));
}

function base64url(bytes) {
  let raw = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    raw += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function gzipStream(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("badCode");
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export function fingerprint(sdp) {
  return /^[ \t]*a=fingerprint:([^\r\n]+)/mi.exec(sdp)?.[1].trim().toLowerCase();
}

export async function parseOffer(code, now = Date.now()) {
  const match = /^sbw1([gu]):([A-Za-z0-9_-]+)$/.exec(code.trim());
  if (!match || match[2].length > 90_000) throw new Error("badCode");
  let offer;
  try {
    const encoded = Uint8Array.from(atob(match[2].replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
    const body = match[1] === "g" ? await gzipStream(encoded, new DecompressionStream("gzip"), SESSION_LIMIT) : encoded;
    if (body.length > SESSION_LIMIT) throw new Error("badCode");
    offer = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new Error("badCode");
  }
  if (offer?.v !== 1 || offer.k !== "offer" || typeof offer.sid !== "string" || !/^[0-9a-f]{16}$/.test(offer.sid) ||
      typeof offer.tok !== "string" || !/^[0-9a-f]{32}$/.test(offer.tok) || typeof offer.sdp !== "string" ||
      !offer.fp || offer.fp !== fingerprint(offer.sdp) || !Number.isSafeInteger(offer.exp)) {
    throw new Error("badCode");
  }
  if (offer.exp < now) throw new Error("expired");
  const { sid, exp, sdp, tok } = offer;
  const key = await crypto.subtle.importKey("raw", bytesFromHex(tok), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return { sid, exp, sdp, key };
}

export async function createAnswerCode(session, sdp) {
  const fp = fingerprint(sdp);
  if (!fp) throw new Error("badCode");
  const proof = await sign(session.key, `sbw1|answer|${session.sid}|${fp}`);
  const body = text.encode(JSON.stringify({ v: 1, k: "answer", sid: session.sid, sdp, proof, name: "SimBridge Web" }));
  if (body.length > SESSION_LIMIT) throw new Error("badCode");
  const gzip = await gzipStream(body, new CompressionStream("gzip"), SESSION_LIMIT + 1024);
  return gzip.length < body.length ? "sbw1ag:" + base64url(gzip) : "sbw1au:" + base64url(body);
}

export async function clientHello(session, request, now = Date.now()) {
  const { exp, key, sid } = session;
  if (exp < now) throw new Error("expired");
  if (request.sid !== sid || !/^[0-9a-f]{32}$/.test(request.nonce)) throw new Error("authError");
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const proof = await sign(key, `sbw1|dc|${sid}|${request.nonce}|${nonce}`);
  const hello = { t: "auth.hello", sid, clientNonce: nonce, proof, name: "SimBridge Web", codecs: ["pcm16"] };
  const verify = async reply => {
    if (reply.sid !== sid || !/^[0-9a-f]{64}$/.test(reply.proof)) return false;
    return crypto.subtle.verify("HMAC", key, bytesFromHex(reply.proof), text.encode(`sbw1|ok|${sid}|${nonce}|${request.nonce}`));
  };
  return { hello, verify };
}
