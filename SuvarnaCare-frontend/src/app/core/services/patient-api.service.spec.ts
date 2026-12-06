import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { PatientApiService } from './patient-api.service';
import { ApiResponse } from '../interfaces/api-response.interface';
import { PatientResponseDto } from '../dto/patient.dto';

describe('PatientApiService - Pagination Tests', () => {
  let service: PatientApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        PatientApiService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(PatientApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should initialize with default pageSize of 10 and 10 initial patients', () => {
    expect(service.pageSize()).toBe(10);
    expect(service.currentPage()).toBe(1);
    expect(service.patients().length).toBe(10);
    expect(service.totalPatients()).toBe(25);
    expect(service.totalPages()).toBe(3);
  });

  it('should request page 1 with 10 contacts and update signals on response', () => {
    const mockResponse: ApiResponse<PatientResponseDto[]> = {
      success: true,
      message: 'Retrieved 10 patients successfully.',
      databaseConnected: true,
      timestamp: new Date().toISOString(),
      pagination: {
        total: 25,
        start: 0,
        pageSize: 10,
        page: 1,
        totalPages: 3,
      },
      data: Array.from({ length: 10 }, (_, i) => ({
        id: `p-${i + 1}`,
        name: `Child ${i + 1}`,
        birthDate: '2024-01-01',
        age: '2 yrs',
        phone: `987654321${i}`,
        registrationDate: '2026-01-01',
        doctorId: 'usr_demo_001',
        history: {},
      })),
    };

    service.loadPatients({ start: 0, pageSize: 10, page: 1 }).subscribe((patients) => {
      expect(patients.length).toBe(10);
      expect(service.currentPage()).toBe(1);
      expect(service.pageSize()).toBe(10);
      expect(service.totalPatients()).toBe(25);
      expect(service.totalPages()).toBe(3);
    });

    const req = httpMock.expectOne((r) => r.url.includes('/api/patients'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('start')).toBe('0');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.get('page')).toBe('1');
    req.flush(mockResponse);
  });

  it('should request page 2 (next 10 contacts) with start=10, pageSize=10, page=2 when next is clicked', () => {
    const mockResponsePage2: ApiResponse<PatientResponseDto[]> = {
      success: true,
      message: 'Retrieved 10 patients successfully.',
      databaseConnected: true,
      timestamp: new Date().toISOString(),
      pagination: {
        total: 25,
        start: 10,
        pageSize: 10,
        page: 2,
        totalPages: 3,
      },
      data: Array.from({ length: 10 }, (_, i) => ({
        id: `p-${i + 11}`,
        name: `Child ${i + 11}`,
        birthDate: '2024-01-01',
        age: '2 yrs',
        phone: `987654322${i}`,
        registrationDate: '2026-01-01',
        doctorId: 'usr_demo_001',
        history: {},
      })),
    };

    service.loadPatients({ start: 10, pageSize: 10, page: 2 }).subscribe((patients) => {
      expect(patients.length).toBe(10);
      expect(patients[0].id).toBe('p-11');
      expect(service.currentPage()).toBe(2);
      expect(service.pageSize()).toBe(10);
      expect(service.totalPatients()).toBe(25);
      expect(service.totalPages()).toBe(3);
    });

    const req = httpMock.expectOne((r) => r.url.includes('/api/patients'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('start')).toBe('10');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(mockResponsePage2);
  });

  it('should handle local fallback offline pagination correctly for page 1 and page 2', (done) => {
    service.loadPatients({ start: 0, pageSize: 10, page: 1 }).subscribe((p1) => {
      expect(p1.length).toBe(10);
      expect(service.currentPage()).toBe(1);
      expect(service.totalPages()).toBe(3);

      // Now request page 2 offline
      service.loadPatients({ start: 10, pageSize: 10, page: 2 }).subscribe((p2) => {
        expect(p2.length).toBe(10);
        expect(service.currentPage()).toBe(2);
        expect(p2[0].name).not.toBe(p1[0].name);
        done();
      });

      const req2 = httpMock.expectOne((r) => r.url.includes('/api/patients'));
      req2.error(new ProgressEvent('Network error'));
    });

    const req1 = httpMock.expectOne((r) => r.url.includes('/api/patients'));
    req1.error(new ProgressEvent('Network error'));
  });
});
