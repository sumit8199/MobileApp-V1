import SuperTest from 'supertest';
import app from './app.js';
import { signJwtToken, verifyJwtToken } from './middlewares/auth.middleware.js';

describe('PatientService App & Security', () => {
  it('should return 200 UP on GET /health and GET /api/v1/health', async () => {
    const res1 = await SuperTest(app).get('/health');
    expect(res1.status).toBe(200);
    expect(res1.body.service).toBe('PatientService');
    expect(res1.body.status).toBe('UP');
    expect(res1.headers['x-request-id']).toBeDefined();
    expect(res1.headers['x-content-type-options']).toBe('nosniff');

    const res2 = await SuperTest(app).get('/api/v1/health');
    expect(res2.status).toBe(200);
    expect(res2.body.status).toBe('UP');
  });

  it('should reject unauthenticated requests to /api/patients with 401', async () => {
    const res = await SuperTest(app).get('/api/patients');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('should reject forged or tampered JWT signatures', () => {
    const token = signJwtToken({ id: 'usr_demo_001', role: 'doctor' });
    const [header, payload] = token.split('.');
    const forged = `${header}.${payload}.invalidsignature`;

    expect(verifyJwtToken(token).valid).toBe(true);
    expect(verifyJwtToken(forged).valid).toBe(false);
  });
});
