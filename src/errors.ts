export class IdempotencyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyError';
  }
}

export class MissingKeyError extends IdempotencyError {
  constructor(headerName: string) {
    super(`Missing required header: ${headerName}`);
    this.name = 'MissingKeyError';
  }
}

export class ConflictError extends IdempotencyError {
  constructor(msg = 'Idempotency conflict: conflicting request fingerprint for same key') {
    super(msg);
    this.name = 'ConflictError';
  }
}
