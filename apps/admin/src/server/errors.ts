/** A business-rule failure with an HTTP status and a message safe to show to admins. */
export class ServiceError extends Error {
  constructor(public readonly status: number, message: string, public readonly fieldErrors?: Record<string, string[]>) {
    super(message);
  }
}

export const notFound = (what: string) => new ServiceError(404, `${what} not found.`);
