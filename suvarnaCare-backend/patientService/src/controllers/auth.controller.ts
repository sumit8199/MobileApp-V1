import { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http.constants.js';
import { isSqlConnected } from '../database/sql-connection.js';
import { AuthService } from '../services/auth.service.js';
import { catchAsync } from '../utils/app-error.js';

export class AuthController {
  constructor(private readonly authService = new AuthService()) {}

  login = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: 'Login successful',
      token: result.token,
      user: result.user,
      timestamp: new Date().toISOString(),
      databaseConnected: isSqlConnected(),
    });
  });

  register = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.register(req.body);
    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: 'Your doctor account has been registered successfully.',
      token: result.token,
      user: result.user,
      timestamp: new Date().toISOString(),
      databaseConnected: isSqlConnected(),
    });
  });

  generateToken = catchAsync(async (_req: Request, res: Response): Promise<void> => {
    const result = await this.authService.generateDemoToken();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      token: result.token,
      user: result.user,
      timestamp: new Date().toISOString(),
    });
  });

  verify = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const authHeader = (req.headers.authorization || req.headers.Authorization) as string | undefined;
    const payload = this.authService.verifyAuthHeader(authHeader);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      valid: true,
      user: payload,
      timestamp: new Date().toISOString(),
    });
  });
}
