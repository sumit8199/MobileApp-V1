import { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http.constants.js';
import { isSqlConnected } from '../database/sql-connection.js';
import { buildApiResponse, buildPaginatedApiResponse } from '../dtos/patient.backend.dto.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { PatientService } from '../services/patient.service.js';
import { catchAsync, NotFoundError } from '../utils/app-error.js';
import { ValidatedPatientQuery } from '../validations/patient.validation.js';

export class PatientController {
  constructor(private readonly service = new PatientService()) {}

  private getDoctorId(req: Request): string {
    const authReq = req as AuthenticatedRequest;
    return authReq.user?.id || authReq.user?.email || 'usr_demo_001';
  }

  getAll = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const query = (req as Request & { validatedQuery?: ValidatedPatientQuery }).validatedQuery || {};
    const result = await this.service.getAllPatients({ ...query, doctorId });

    res.status(HTTP_STATUS.OK).json(
      buildPaginatedApiResponse(
        result.items,
        {
          total: result.total,
          start: result.start,
          pageSize: result.pageSize,
          page: result.page,
          totalPages: result.totalPages,
        },
        `Retrieved ${result.items.length} patients successfully.`,
        isSqlConnected()
      )
    );
  });

  getById = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const patient = await this.service.getPatientById(req.params.id, doctorId);
    if (!patient) {
      throw new NotFoundError(`Patient with ID ${req.params.id} not found.`);
    }
    res.status(HTTP_STATUS.OK).json(buildApiResponse(patient, 'Patient found.', isSqlConnected()));
  });

  create = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const created = await this.service.registerPatient(req.body, doctorId);
    res
      .status(HTTP_STATUS.CREATED)
      .json(buildApiResponse(created, 'Patient registered successfully.', isSqlConnected()));
  });

  update = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const updated = await this.service.updatePatient(req.params.id, req.body, doctorId);
    if (!updated) {
      throw new NotFoundError(`Patient with ID ${req.params.id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(buildApiResponse(updated, 'Patient updated successfully.', isSqlConnected()));
  });

  delete = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const deleted = await this.service.deletePatient(req.params.id, doctorId);
    if (!deleted) {
      throw new NotFoundError(`Patient with ID ${req.params.id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(buildApiResponse({ id: req.params.id }, 'Patient deleted successfully.', isSqlConnected()));
  });

  addHistory = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const updated = await this.service.recordSessionHistory(req.params.id, req.body, doctorId);
    if (!updated) {
      throw new NotFoundError(`Patient with ID ${req.params.id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(buildApiResponse(updated, 'Patient session history saved.', isSqlConnected()));
  });

  healthCheck = (_req: Request, res: Response): void => {
    res.status(HTTP_STATUS.OK).json({
      service: 'PatientService',
      status: 'UP',
      database: 'MySQL Server',
      databaseConnected: isSqlConnected(),
      timestamp: new Date().toISOString(),
    });
  };
}
