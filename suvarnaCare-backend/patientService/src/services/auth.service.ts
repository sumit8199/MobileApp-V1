import { DoctorRepository } from '../repositories/doctor.repository.js';
import { IDoctorResponseDto } from '../interfaces/doctor.backend.interface.js';
import { toDoctorResponseDto } from '../mappers/patient.mapper.js';
import { signJwtToken, verifyJwtToken } from '../middlewares/auth.middleware.js';
import { verifyPassword } from '../utils/password.util.js';
import { ConflictError, UnauthorizedError } from '../utils/app-error.js';
import { LoginPayload, RegisterPayload } from '../validations/auth.validation.js';

export interface AuthResultDto {
  token: string;
  user: IDoctorResponseDto;
}

export class AuthService {
  constructor(private readonly doctorRepository = new DoctorRepository()) {}

  async login(payload: LoginPayload): Promise<AuthResultDto> {
    let doctor = await this.doctorRepository.findByEmail(payload.identifier);

    if (!doctor && payload.identifier === 'doctor@suvarnacare.com') {
      doctor = await this.doctorRepository.findById('usr_demo_001');
    }

    if (!doctor) {
      throw new UnauthorizedError('No doctor account found with this email.', 'ACCOUNT_NOT_FOUND');
    }

    if (!verifyPassword(payload.password, doctor.password)) {
      throw new UnauthorizedError('Invalid password. Please check your credentials.', 'INVALID_CREDENTIALS');
    }

    const expiresInSeconds = payload.rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60;
    const token = signJwtToken(
      { id: doctor.id, email: doctor.email, role: 'doctor' },
      expiresInSeconds
    );

    return { token, user: toDoctorResponseDto(doctor) };
  }

  async register(payload: RegisterPayload): Promise<AuthResultDto> {
    const existing = await this.doctorRepository.findByEmail(payload.email);
    if (existing) {
      throw new ConflictError('A doctor account with this email already exists. Please login.');
    }

    const createdDoctor = await this.doctorRepository.create({
      email: payload.email,
      password: payload.password,
    });

    const token = signJwtToken(
      { id: createdDoctor.id, email: createdDoctor.email, role: 'doctor' },
      30 * 24 * 60 * 60
    );

    return { token, user: toDoctorResponseDto(createdDoctor) };
  }

  async generateDemoToken(): Promise<AuthResultDto> {
    const demoDoctor = (await this.doctorRepository.findByEmail('doctor@suvarnacare.com')) || {
      id: 'usr_demo_001',
      email: 'doctor@suvarnacare.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const token = signJwtToken(
      { id: demoDoctor.id, email: demoDoctor.email, role: 'doctor' },
      30 * 24 * 60 * 60
    );

    return { token, user: toDoctorResponseDto(demoDoctor) };
  }

  verifyAuthHeader(authHeader?: string): unknown {
    if (!authHeader) {
      throw new UnauthorizedError('Missing Authorization header.');
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const result = verifyJwtToken(token);
    if (!result.valid) {
      throw new UnauthorizedError(result.error || 'Invalid token.');
    }
    return result.payload;
  }
}
