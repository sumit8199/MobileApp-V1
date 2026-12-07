import { PatientRepository } from '../repositories/patient.repository.js';
import { ReminderRepository } from '../repositories/reminder.repository.js';
import {
  CreatePatientRequestDto,
  UpdatePatientRequestDto,
  AddSessionHistoryRequestDto,
  PatientResponseDto,
  buildCreatePatientDto,
  buildUpdatePatientDto,
} from '../dtos/patient.backend.dto.js';
import { toPatientResponseDto, toPatientListResponseDto } from '../mappers/patient.mapper.js';
import { IPaginatedResult, IPatientFilterQuery } from '../interfaces/patient.backend.interface.js';
import { BadRequestError } from '../utils/app-error.js';
import { calculateOffsetDate } from '../utils/date.util.js';
import { logger } from '../utils/logger.js';

export class PatientService {
  constructor(
    private readonly repository = new PatientRepository(),
    private readonly reminderRepository = new ReminderRepository()
  ) {}

  async getAllPatients(filter?: IPatientFilterQuery): Promise<IPaginatedResult<PatientResponseDto>> {
    const result = await this.repository.findAll(filter);
    return {
      ...result,
      items: toPatientListResponseDto(result.items),
    };
  }

  async getPatientById(id: string, doctorId?: string): Promise<PatientResponseDto | null> {
    const entity = await this.repository.findById(id, doctorId);
    return entity ? toPatientResponseDto(entity) : null;
  }

  async registerPatient(rawInput: unknown, doctorId?: string): Promise<PatientResponseDto> {
    const dto: CreatePatientRequestDto = buildCreatePatientDto(rawInput, doctorId);

    if (!dto.name) {
      throw new BadRequestError('Validation Error: Patient name is required.');
    }
    if (!dto.phone || dto.phone.length !== 10) {
      throw new BadRequestError('Validation Error: Valid 10-digit mobile number is required.');
    }

    const created = await this.repository.create(dto);
    return toPatientResponseDto(created);
  }

  async updatePatient(
    id: string,
    rawInput: unknown,
    doctorId?: string
  ): Promise<PatientResponseDto | null> {
    const dto: UpdatePatientRequestDto = buildUpdatePatientDto(rawInput);
    if (doctorId && !dto.doctorId) {
      dto.doctorId = doctorId;
    }

    const updated = await this.repository.update(id, dto, doctorId);
    return updated ? toPatientResponseDto(updated) : null;
  }

  async deletePatient(id: string, doctorId?: string): Promise<boolean> {
    return this.repository.delete(id, doctorId);
  }

  async recordSessionHistory(
    id: string,
    history: AddSessionHistoryRequestDto,
    doctorId?: string
  ): Promise<PatientResponseDto | null> {
    if (!history.pushyaDate) {
      throw new BadRequestError('Validation Error: pushyaDate is required.');
    }

    const updated = await this.repository.saveHistory(id, history, doctorId);
    if (updated) {
      await this.syncThankYouReminderForVisit(updated.id, updated.name, updated.phone, history);
    }
    return updated ? toPatientResponseDto(updated) : null;
  }

  private async syncThankYouReminderForVisit(
    patientId: string,
    patientName: string,
    phone: string,
    history: AddSessionHistoryRequestDto
  ): Promise<void> {
    try {
      const pushyaDate = history.pushyaDate || history.sessionDate;
      if (!pushyaDate) return;

      const isAttended =
        history.attended !== undefined
          ? Boolean(history.attended)
          : history.visited !== undefined
            ? Boolean(history.visited)
            : true;

      const existing = await this.reminderRepository.findByPatientDateStage(patientId, pushyaDate, 3);

      if (isAttended) {
        if (!existing) {
          const followUpDate = calculateOffsetDate(pushyaDate, 1);
          const created = await this.reminderRepository.createReminder({
            patientId,
            patientName,
            phone,
            pushyaDate,
            stage: 3,
            scheduledDate: followUpDate,
          });
          await this.reminderRepository.addLog(
            created.id,
            'THANK_YOU_SCHEDULED',
            `Scheduled +1 day post-attendance thank-you message for ${patientName} (${followUpDate})`
          );
        }
      } else if (existing && existing.status === 'scheduled') {
        await this.reminderRepository.deletePendingReminder(existing.id);
      }
    } catch (err: any) {
      logger.warn('Failed to sync +1 day thank-you reminder on attendance update', {
        error: err?.message,
      });
    }
  }
}
