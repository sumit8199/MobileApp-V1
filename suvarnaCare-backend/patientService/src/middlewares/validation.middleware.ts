import { NextFunction, Request, RequestHandler, Response } from 'express';
import { BadRequestError } from '../utils/app-error.js';

export type ValidatorFn<T = unknown> = (input: unknown) => T;

export function validateBody<T>(validator: ValidatorFn<T>): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = validator(req.body);
      next();
    } catch (err) {
      next(err instanceof BadRequestError ? err : new BadRequestError((err as Error).message));
    }
  };
}

export function validateQuery<T>(validator: ValidatorFn<T>): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      (req as Request & { validatedQuery?: T }).validatedQuery = validator(req.query);
      next();
    } catch (err) {
      next(err instanceof BadRequestError ? err : new BadRequestError((err as Error).message));
    }
  };
}
