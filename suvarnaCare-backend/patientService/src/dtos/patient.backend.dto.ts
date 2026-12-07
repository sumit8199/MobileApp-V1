import {
  IPatientHistoryMap,
  StageDeliveryStatus,
} from '../interfaces/patient.backend.interface.js';
import {
  calculateAge,
  toPatientResponseDto,
  toPatientListResponseDto,
} from '../mappers/patient.mapper.js';

export { calculateAge, toPatientResponseDto, toPatientListResponseDto };

export interface CreatePatientRequestDto {
  name: string;
  birthDate?: string;
  phone: string;
  registrationDate?: string;
  initialPushyaDate?: string;
  doctorId?: string;
}

export interface UpdatePatientRequestDto {
  name?: string;
  birthDate?: string;
  phone?: string;
  registrationDate?: string;
  doctorId?: string;
}

export interface AddSessionHistoryRequestDto {
  pushyaDate: string;
  sessionDate?: string;
  attended?: boolean;
  attendedAt?: string;
  visited?: boolean;
  visitedAt?: string;
  doseAdministered?: boolean;
  notes?: string;
  stage1Status?: StageDeliveryStatus | string;
  stage1At?: string;
  stage2Status?: StageDeliveryStatus | string;
  stage2At?: string;
}

export interface PatientResponseDto {
  id: string;
  name: string;
  birthDate: string;
  age: string;
  phone: string;
  registrationDate: string;
  doctorId?: string;
  history: IPatientHistoryMap;
}

export interface PaginationMetadata {
  total: number;
  start: number;
  pageSize: number;
  page: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  pagination?: PaginationMetadata;
  error?: string;
  timestamp: string;
  databaseConnected?: boolean;
}

export function buildCreatePatientDto(raw: any, doctorId?: string): CreatePatientRequestDto {
  let birthDate = raw.birthDate || raw.birth_date || '';
  if (!birthDate && raw.age) {
    const years = parseInt(raw.age, 10) || 2;
    const est = new Date();
    est.setFullYear(est.getFullYear() - years);
    birthDate = est.toISOString().split('T')[0];
  }

  return {
    name: String(raw.name || '').trim(),
    birthDate: String(birthDate || '').trim(),
    phone: String(raw.phone || '').replace(/\D/g, '').slice(0, 10),
    registrationDate: raw.registrationDate || raw.registration_date || new Date().toISOString().split('T')[0],
    initialPushyaDate: raw.nextPushya || raw.initialPushyaDate,
    doctorId: raw.doctorId || raw.doctor_id || doctorId,
  };
}

export function buildUpdatePatientDto(raw: any): UpdatePatientRequestDto {
  const dto: UpdatePatientRequestDto = {};
  if (raw.name !== undefined) dto.name = String(raw.name).trim();
  if (raw.birthDate !== undefined || raw.birth_date !== undefined) {
    dto.birthDate = String(raw.birthDate || raw.birth_date || '').trim();
  }
  if (raw.phone !== undefined) dto.phone = String(raw.phone).replace(/\D/g, '').slice(0, 10);
  if (raw.registrationDate !== undefined || raw.registration_date !== undefined) {
    dto.registrationDate = String(raw.registrationDate || raw.registration_date).trim();
  }
  if (raw.doctorId !== undefined || raw.doctor_id !== undefined) {
    dto.doctorId = String(raw.doctorId || raw.doctor_id).trim();
  }
  return dto;
}

export function buildApiResponse<T>(
  data: T,
  message = 'Success',
  databaseConnected = true
): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
    databaseConnected,
  };
}

export function buildPaginatedApiResponse<T>(
  data: T,
  pagination: PaginationMetadata,
  message = 'Success',
  databaseConnected = true
): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    pagination,
    timestamp: new Date().toISOString(),
    databaseConnected,
  };
}
