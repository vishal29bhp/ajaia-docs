import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import type { ApiErrorBody } from "../shared/types.js";

/** An error whose message is safe and useful to show to the person using the app. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new ApiError(400, "bad_request", message);
export const forbidden = (message: string) => new ApiError(403, "forbidden", message);
export const notFound = (message: string) => new ApiError(404, "not_found", message);

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof ZodError) return badRequest(err.issues[0]?.message ?? "Invalid request.");
  if (err instanceof multer.MulterError) {
    return err.code === "LIMIT_FILE_SIZE"
      ? new ApiError(413, "too_large", "That file is larger than the 2 MB limit.")
      : badRequest("Upload one file at a time.");
  }
  // Errors raised by Express's own body parser carry a type and a 4xx status.
  const type = (err as { type?: string } | null)?.type;
  if (type === "entity.too.large") {
    return new ApiError(413, "too_large", "This document is too large to save.");
  }
  if (type === "entity.parse.failed") return badRequest("The request body is not valid JSON.");
  // Postgres can't store NUL characters or half of a surrogate pair.
  const code = (err as { code?: string } | null)?.code;
  if (code === "22021" || code === "22P05" || code === "22P02") {
    return badRequest("The text contains characters that can't be saved.");
  }
  // Express marks other malformed requests, such as a broken address, with a 4xx status.
  const status = (err as { status?: number } | null)?.status;
  if (status && status >= 400 && status < 500) return badRequest("The request could not be read.");

  console.error(err);
  return new ApiError(500, "internal", "Something went wrong on our side. Please try again.");
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const { status, code, message } = toApiError(err);
  const body: ApiErrorBody = { error: { code, message } };
  res.status(status).json(body);
};
