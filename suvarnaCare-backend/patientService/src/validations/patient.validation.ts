import { BadRequestError } from '../utils/app-error.js';
import {
  AddSessionHistoryRequestDto,
  CreatePatientRequestDto,
  UpdatePatientRequestDto,
  buildCreatePatientDto,
  buildUpdatePatientDto,
} from '../dtos/patient.backend.dto.js';

export interface ValidatedPatientQuery {
  search?: string;
  start?: number;
  pageSize?: number;
  page?: number;
  limit?: number;
  offset?: number;
}

function parseOptionalInt(value: unknown, field: string, min = 0): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new BadRequestError(`Validation Error: '${field}' must be an integer >= ${min}.`, 'VALIDATION_ERROR');
  }
  return parsed;
}

export function validatePatientListQuery(raw: unknown): ValidatedPatientQuery {
  const query = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const search = typeof query.search === 'string' ? query.search.trim() : undefined;

  return {
    search: search || undefined,
    start: parseOptionalInt(query.start, 'start', 0),
    pageSize: parseOptionalInt(query.pageSize, 'pageSize', 1),
    page: parseOptionalInt(query.page, 'page', 1),
    limit: parseOptionalInt(query.limit, 'limit', 1),
    offset: parseOptionalInt(query.offset, 'offset', 0),
  };
}

export function validateCreatePatientPayload(raw: unknown): CreatePatientRequestDto {
  if (!raw || typeof raw !== 'object') {
    throw new BadRequestError('Validation Error: Request body must be an object.', 'VALIDATION_ERROR');
  }
  const dto = buildCreatePatientDto(raw);
  if (!dto.name) {
    throw new BadRequestError('Validation Error: Patient name is required.', 'VALIDATION_ERROR');
  }
  if (!dto.phone || dto.phone.length !== 10) {
    throw new BadRequestError('Validation Error: Valid 10-digit mobile number is required.', 'VALIDATION_ERROR');
  }
  return dto;
}

export function validateUpdatePatientPayload(raw: unknown): UpdatePatientRequestDto {
  if (!raw || typeof raw !== 'object') {
    throw new BadRequestError('Validation Error: Request body must be an object.', 'VALIDATION_ERROR');
  }
  const dto = buildUpdatePatientDto(raw);
  if (dto.phone !== undefined && dto.phone.length !== 10) {
    throw new BadRequestError('Validation Error: Valid 10-digit mobile number is required.', 'VALIDATION_ERROR');
  }
  if (dto.name !== undefined && !dto.name) {
    throw new BadRequestError('Validation Error: Patient name cannot be empty.', 'VALIDATION_ERROR');
  }
  return dto;
}

export function validateSessionHistoryPayload(raw: unknown): AddSessionHistoryRequestDto {
  if (!raw || typeof raw !== 'object') {
    throw new BadRequestError('Validation Error: Request body must be an object.', 'VALIDATION_ERROR');
  }
  const body = raw as Record<string, unknown>;
  const pushyaDate = String(body.pushyaDate || body.sessionDate || '').trim();
  if (!pushyaDate) {
    throw new BadRequestError('Validation Error: pushyaDate is required.', 'VALIDATION_ERROR');
  }
  return {
    ...(body as unknown as AddSessionHistoryRequestDto),
    pushyaDate,
  };
}
