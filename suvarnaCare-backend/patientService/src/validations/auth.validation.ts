import { BadRequestError } from '../utils/app-error.js';

export interface LoginPayload {
  identifier: string;
  password: string;
  rememberMe: boolean;
}

export interface RegisterPayload {
  email: string;
  password: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginPayload(raw: unknown): LoginPayload {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const identifier = String(body.email || body.emailOrPhone || '').trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!identifier || !password) {
    throw new BadRequestError('Email and password are required.', 'VALIDATION_ERROR');
  }

  return {
    identifier,
    password,
    rememberMe: Boolean(body.rememberMe),
  };
}

export function validateRegisterPayload(raw: unknown): RegisterPayload {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    throw new BadRequestError('Email and password are required.', 'VALIDATION_ERROR');
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new BadRequestError('Please provide a valid email address.', 'VALIDATION_ERROR');
  }

  if (password.length < 6) {
    throw new BadRequestError('Password must be at least 6 characters long.', 'VALIDATION_ERROR');
  }

  return { email, password };
}
