import { IDoctorEntity, IDoctorResponseDto } from '../interfaces/doctor.backend.interface.js';
import { IPatientEntity } from '../interfaces/patient.backend.interface.js';
import { PatientResponseDto } from '../dtos/patient.backend.dto.js';

export function calculateAge(birthDateStr: string | Date): string {
  if (!birthDateStr) return '';
  const dob = new Date(birthDateStr);
  if (isNaN(dob.getTime())) return '';

  const today = new Date();
  let years = today.getFullYear() - dob.getFullYear();
  let months = today.getMonth() - dob.getMonth();
  const days = today.getDate() - dob.getDate();

  if (days < 0) months--;
  if (months < 0) {
    years--;
    months += 12;
  }

  if (years < 0) return 'Just born';
  if (years === 0) {
    if (months === 0) {
      const diffDays = Math.max(0, Math.floor((today.getTime() - dob.getTime()) / (1000 * 60 * 60 * 24)));
      return diffDays === 1 ? '1 day' : `${diffDays} days`;
    }
    return months === 1 ? '1 mo' : `${months} mo`;
  }
  if (years === 1 && months === 0) return '1 yr';
  if (months === 0) return `${years} yrs`;
  if (years < 3) return `${years} yr${years > 1 ? 's' : ''} ${months} mo`;
  return `${years} yrs`;
}

export function toPatientResponseDto(entity: IPatientEntity): PatientResponseDto {
  return {
    id: entity.id,
    name: entity.name,
    birthDate: entity.birthDate || '',
    age: calculateAge(entity.birthDate) || entity.age || '',
    phone: entity.phone,
    registrationDate: entity.registrationDate,
    doctorId: entity.doctorId,
    history: entity.history || {},
  };
}

export function toPatientListResponseDto(entities: IPatientEntity[]): PatientResponseDto[] {
  return entities.map(toPatientResponseDto);
}

export function toDoctorResponseDto(doctor: IDoctorEntity): IDoctorResponseDto {
  return {
    id: doctor.id,
    email: doctor.email,
    createdAt: doctor.createdAt,
  };
}
