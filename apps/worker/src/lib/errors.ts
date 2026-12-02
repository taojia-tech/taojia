// Typed HTTP errors. Handlers throw these; the router turns them into JSON.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function badRequest(code: string, message?: string): ApiError {
  return new ApiError(400, code, message);
}

export function unauthorized(code = "Unauthorized", message?: string): ApiError {
  return new ApiError(401, code, message);
}

export function forbidden(code: string, message?: string): ApiError {
  return new ApiError(403, code, message);
}

export function notFound(code = "NotFound", message?: string): ApiError {
  return new ApiError(404, code, message);
}

export function conflict(code: string, message?: string): ApiError {
  return new ApiError(409, code, message);
}

export function serverError(code = "Internal", message?: string): ApiError {
  return new ApiError(500, code, message);
}
