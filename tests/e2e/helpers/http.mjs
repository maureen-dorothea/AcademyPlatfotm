import assert from 'node:assert/strict';

/**
 * Unwraps list responses that may be either a bare array or a standard envelope object.
 */
export function unwrapList(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') {
    const candidateKeys = [
      'data',
      'items',
      'rows',
      'results',
      'records',
      'employees',
      'events',
      'enrollments',
      'approvals',
      'certifications',
      'retraining',
      'bonds',
      'service_bonds',
      'users',
      'delegations',
    ];
    for (const key of candidateKeys) {
      if (Array.isArray(body[key])) return body[key];
    }
  }
  return [];
}

/**
 * Unwraps single-item responses that may be either a bare object or wrapped in { data / item / ... }.
 */
export function unwrapItem(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const candidateKeys = [
    'data',
    'item',
    'event',
    'enrollment',
    'approval',
    'record',
    'user',
    'delegation',
    'evaluation',
    'certification',
    'retraining',
    'bond',
    'service_bond',
  ];
  for (const key of candidateKeys) {
    if (body[key] && typeof body[key] === 'object' && !Array.isArray(body[key])) {
      return body[key];
    }
  }
  return body;
}

/**
 * Asserts two numbers are within tolerance (default 0.01 for TEI formulas).
 */
export function assertCloseTo(actual, expected, tolerance = 0.01, message = '') {
  const numActual = Number(actual);
  assert.ok(
    Number.isFinite(numActual),
    `${message ? `${message}: ` : ''}Expected finite number, got ${JSON.stringify(actual)}`
  );
  const diff = Math.abs(numActual - expected);
  assert.ok(
    diff <= tolerance,
    `${message ? `${message}: ` : ''}Expected ${numActual} to be within ±${tolerance} of ${expected} (diff=${diff})`
  );
}

/**
 * Native fetch HTTP client for opaque-box API testing.
 */
export function createClient(baseUrl, defaultOpts = {}) {
  const normalizedBase = baseUrl.replace(/\/+$/, '');

  async function request(method, reqPath, opts = {}) {
    const url = reqPath.startsWith('http://') || reqPath.startsWith('https://')
      ? reqPath
      : `${normalizedBase}${reqPath.startsWith('/') ? '' : '/'}${reqPath}`;

    const headers = new Headers(defaultOpts.headers || {});
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        if (v !== undefined && v !== null) headers.set(k, String(v));
      }
    }

    const token = opts.token !== undefined ? opts.token : defaultOpts.token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const n8nKey = opts.n8nApiKey !== undefined ? opts.n8nApiKey : defaultOpts.n8nApiKey;
    if (n8nKey) {
      headers.set('X-N8N-API-Key', n8nKey);
    }

    const testClock = opts.testClock !== undefined ? opts.testClock : defaultOpts.testClock;
    if (testClock) {
      headers.set('X-Test-Clock', testClock);
    }

    let bodyPayload;
    if (opts.formData) {
      bodyPayload = opts.formData;
    } else if (opts.body !== undefined) {
      if (typeof opts.body === 'string' || opts.body instanceof Uint8Array || Buffer.isBuffer(opts.body)) {
        bodyPayload = opts.body;
      } else {
        headers.set('Content-Type', 'application/json');
        bodyPayload = JSON.stringify(opts.body);
      }
    }

    const res = await fetch(url, {
      method,
      headers,
      body: bodyPayload,
      signal: AbortSignal.timeout(opts.timeoutMs || 15000),
    });

    if (opts.binary) {
      const arrayBuffer = await res.arrayBuffer();
      return {
        status: res.status,
        ok: res.ok,
        headers: res.headers,
        buffer: Buffer.from(arrayBuffer),
        arrayBuffer,
        body: null,
        rawText: null,
      };
    }

    const rawText = await res.text();
    let parsed = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    return {
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      body: parsed,
      rawText,
      buffer: null,
    };
  }

  return {
    baseUrl: normalizedBase,
    request,
    get: (p, opts = {}) => request('GET', p, opts),
    post: (p, body, opts = {}) => request('POST', p, { ...opts, body }),
    put: (p, body, opts = {}) => request('PUT', p, { ...opts, body }),
    patch: (p, body, opts = {}) => request('PATCH', p, { ...opts, body }),
    delete: (p, opts = {}) => request('DELETE', p, opts),
    postForm: (p, formData, opts = {}) => request('POST', p, { ...opts, formData }),
    getBinary: (p, opts = {}) => request('GET', p, { ...opts, binary: true }),
    withAuth: (token) => createClient(normalizedBase, { ...defaultOpts, token }),
    withN8nKey: (n8nApiKey) => createClient(normalizedBase, { ...defaultOpts, n8nApiKey }),
  };
}
