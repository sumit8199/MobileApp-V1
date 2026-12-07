import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, catchError, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Patient, PatientForm } from '../interfaces/patient.interface';
import { ApiResponse } from '../interfaces/api-response.interface';
import {
  CreatePatientRequestDto,
  UpdatePatientRequestDto,
  AddSessionHistoryRequestDto,
  PatientResponseDto,
} from '../dto/patient.dto';
import {
  buildCreatePatientDto,
  buildUpdatePatientDto,
  buildPatientViewModel,
  buildPatientListViewModel,
  calculateAge,
} from '../dto/dto-builders';
import { DEFAULT_MOCK_PATIENTS } from '../data/seed-patients';
import { AuthService } from './auth.service';

export interface PatientQueryOptions {
  search?: string;
  start?: number;
  pageSize?: number;
  page?: number;
}

@Injectable({
  providedIn: 'root',
})
export class PatientApiService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = environment.patientApiUrl || 'http://localhost:5001/api/patients';

  public patients = signal<Patient[]>([]);
  public totalPatients = signal<number>(0);
  public currentPage = signal<number>(1);
  public pageSize = signal<number>(10);
  public totalPages = signal<number>(1);
  public isLoading = signal<boolean>(false);
  public isDatabaseConnected = signal<boolean>(false);
  public lastError = signal<string | null>(null);

  private mockPatients: Patient[] = DEFAULT_MOCK_PATIENTS.map((p) => ({
    ...p,
    history: { ...p.history },
  }));

  public get currentDoctorId(): string {
    return this.authService.currentUser()?.id || 'usr_demo_001';
  }

  constructor() {
    this.resetForDoctor();
  }

  public resetForDoctor(): void {
    const docId = this.currentDoctorId;
    const initial = this.mockPatients
      .filter((p) => p.doctorId === docId || (!p.doctorId && docId === 'usr_demo_001'))
      .map((p) => ({ ...p, age: calculateAge(p.birthDate) }));
    this.totalPatients.set(initial.length);
    this.totalPages.set(Math.ceil(initial.length / 10) || 1);
    this.pageSize.set(10);
    this.currentPage.set(1);
    this.patients.set(initial.slice(0, 10));
  }

  public loadPatients(options?: PatientQueryOptions | string): Observable<Patient[]> {
    this.isLoading.set(true);

    const query: PatientQueryOptions =
      typeof options === 'string'
        ? { search: options, page: 1, pageSize: 10, start: 0 }
        : options || {};

    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.start !== undefined) params = params.set('start', query.start.toString());
    if (query.pageSize !== undefined) params = params.set('pageSize', query.pageSize.toString());
    if (query.page !== undefined) params = params.set('page', query.page.toString());

    return this.http.get<ApiResponse<PatientResponseDto[]>>(this.apiUrl, { params }).pipe(
      map((res) => {
        this.isDatabaseConnected.set(res.databaseConnected ?? true);
        const list = buildPatientListViewModel(res.data || []);

        if (res.pagination) {
          this.totalPatients.set(res.pagination.total);
          this.currentPage.set(res.pagination.page);
          this.pageSize.set(res.pagination.pageSize || 10);
          this.totalPages.set(res.pagination.totalPages);
        } else {
          const pSize = query.pageSize || 10;
          this.totalPatients.set(list.length);
          this.currentPage.set(1);
          this.pageSize.set(pSize);
          this.totalPages.set(Math.ceil(list.length / pSize) || 1);
        }

        const currentMap = new Map(this.patients().map((p) => [p.id, p]));
        const merged = list.map((remote) => {
          const local = currentMap.get(remote.id);
          return local?.history
            ? { ...remote, history: { ...remote.history, ...local.history } }
            : remote;
        });

        this.patients.set(merged);
        this.isLoading.set(false);
        this.lastError.set(null);
        return merged;
      }),
      catchError((err) => {
        this.isDatabaseConnected.set(false);
        this.isLoading.set(false);
        this.lastError.set(err.message);
        return of(this.applyOfflinePagination(query));
      })
    );
  }

  private applyOfflinePagination(query: PatientQueryOptions): Patient[] {
    const docId = this.currentDoctorId;
    let filtered = this.mockPatients
      .filter((p) => p.doctorId === docId || (!p.doctorId && docId === 'usr_demo_001'))
      .map((p) => ({ ...p, age: calculateAge(p.birthDate) }));

    if (query.search?.trim()) {
      const q = query.search.toLowerCase().trim();
      filtered = filtered.filter((p) => p.name.toLowerCase().includes(q) || p.phone.includes(q));
    }

    const total = filtered.length;
    const pSize = query.pageSize || 10;
    const pStart =
      query.start !== undefined ? query.start : query.page ? (query.page - 1) * pSize : 0;
    const isPaginated =
      query.start !== undefined || query.page !== undefined || query.pageSize !== undefined;
    const sliced = isPaginated ? filtered.slice(pStart, pStart + pSize) : filtered;

    this.totalPatients.set(total);
    this.currentPage.set(isPaginated ? Math.floor(pStart / pSize) + 1 : 1);
    this.pageSize.set(pSize);
    this.totalPages.set(isPaginated ? Math.ceil(total / pSize) || 1 : 1);
    this.patients.set(sliced);
    return sliced;
  }

  public getPatientById(id: string): Observable<Patient | null> {
    return this.http.get<ApiResponse<PatientResponseDto>>(`${this.apiUrl}/${id}`).pipe(
      map((res) => (res.data ? buildPatientViewModel(res.data) : null)),
      catchError(() => of(this.patients().find((p) => p.id === id) || null))
    );
  }

  public createPatient(form: PatientForm, nextPushyaDate?: string): Observable<Patient> {
    this.isLoading.set(true);
    const docId = this.currentDoctorId;
    const dto: CreatePatientRequestDto = buildCreatePatientDto(
      { ...form, doctorId: form.doctorId || docId },
      nextPushyaDate
    );

    return this.http.post<ApiResponse<PatientResponseDto>>(this.apiUrl, dto).pipe(
      map((res) => {
        this.isDatabaseConnected.set(res.databaseConnected ?? true);
        const created = buildPatientViewModel(res.data);
        this.prependPatient(created);
        this.isLoading.set(false);
        return created;
      }),
      catchError(() => {
        this.isLoading.set(false);
        const fallbackPatient: Patient = {
          id: Date.now().toString(),
          name: dto.name,
          birthDate: dto.birthDate || '',
          age: calculateAge(dto.birthDate || ''),
          phone: dto.phone,
          registrationDate: dto.registrationDate || new Date().toISOString().split('T')[0],
          doctorId: docId,
          history: {},
        };
        this.mockPatients.unshift(fallbackPatient);
        this.prependPatient(fallbackPatient);
        return of(fallbackPatient);
      })
    );
  }

  private prependPatient(patient: Patient): void {
    this.totalPatients.update((c) => c + 1);
    this.totalPages.set(Math.ceil(this.totalPatients() / this.pageSize()) || 1);
    this.patients.update((prev) => [patient, ...prev.slice(0, this.pageSize() - 1)]);
  }

  public updatePatient(id: string, form: Partial<PatientForm>): Observable<Patient | null> {
    const dto: UpdatePatientRequestDto = buildUpdatePatientDto(form);

    return this.http.put<ApiResponse<PatientResponseDto>>(`${this.apiUrl}/${id}`, dto).pipe(
      map((res) => {
        if (!res.data) return null;
        const updated = buildPatientViewModel(res.data);
        this.patients.update((prev) => prev.map((p) => (p.id === id ? updated : p)));
        return updated;
      }),
      catchError(() => {
        let fallbackUpdated: Patient | null = null;
        this.patients.update((prev) =>
          prev.map((p) => {
            if (p.id !== id) return p;
            const birthDate = form.birthDate || p.birthDate;
            fallbackUpdated = {
              ...p,
              name: form.name?.trim() || p.name,
              birthDate,
              age: calculateAge(birthDate),
              phone: (form.phone || p.phone).replace(/\D/g, '').slice(0, 10),
              registrationDate: form.registrationDate || p.registrationDate,
            };
            return fallbackUpdated;
          })
        );
        return of(fallbackUpdated);
      })
    );
  }

  public deletePatient(id: string): Observable<boolean> {
    const removeLocal = () => {
      this.patients.update((prev) => prev.filter((p) => p.id !== id));
      this.mockPatients = this.mockPatients.filter((p) => p.id !== id);
      this.totalPatients.update((c) => Math.max(0, c - 1));
      this.totalPages.set(Math.ceil(this.totalPatients() / this.pageSize()) || 1);
    };

    return this.http.delete<ApiResponse<{ id: string }>>(`${this.apiUrl}/${id}`).pipe(
      map(() => {
        removeLocal();
        return true;
      }),
      catchError(() => {
        removeLocal();
        return of(true);
      })
    );
  }

  public recordSession(
    patientId: string,
    pushyaDate: string,
    _stage1Status?: string,
    _stage2Status?: string,
    attended?: boolean,
    notes?: string
  ): Observable<Patient | null> {
    return this.markVisit(patientId, pushyaDate, attended ?? true, notes);
  }

  public markVisit(
    patientId: string,
    sessionDate: string,
    visited: boolean,
    notes?: string
  ): Observable<Patient | null> {
    const visitedAt = visited
      ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined;

    this.patients.update((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        const nextHistory = { ...(p.history || {}) };
        nextHistory[sessionDate] = {
          sessionDate,
          attended: visited,
          attendedAt: visited ? visitedAt || '10:00 AM' : undefined,
          visited,
          visitedAt: visited ? visitedAt || '10:00 AM' : undefined,
          doseAdministered: visited,
          notes: notes !== undefined ? notes : nextHistory[sessionDate]?.notes,
        };
        return { ...p, history: nextHistory };
      })
    );

    const dto: AddSessionHistoryRequestDto = {
      pushyaDate: sessionDate,
      sessionDate,
      attended: visited,
      attendedAt: visited ? visitedAt || '10:00 AM' : undefined,
      visited,
      visitedAt: visited ? visitedAt || '10:00 AM' : undefined,
      doseAdministered: visited,
      notes,
    };

    return this.http
      .post<ApiResponse<PatientResponseDto>>(`${this.apiUrl}/${patientId}/history`, dto)
      .pipe(
        map((res) => {
          if (!res?.data) {
            return this.patients().find((p) => p.id === patientId) || null;
          }
          const updated = buildPatientViewModel(res.data);
          if (updated.history?.[sessionDate]) {
            updated.history[sessionDate].attended = visited;
            updated.history[sessionDate].attendedAt = visited ? visitedAt || '10:00 AM' : undefined;
            updated.history[sessionDate].visited = visited;
            updated.history[sessionDate].visitedAt = visited ? visitedAt || '10:00 AM' : undefined;
            updated.history[sessionDate].doseAdministered = visited;
          }
          this.patients.update((prev) => prev.map((p) => (p.id === patientId ? updated : p)));
          return updated;
        }),
        catchError(() => of(this.patients().find((p) => p.id === patientId) || null))
      );
  }

  public toggleVisit(patientId: string, sessionDate: string): Observable<Patient | null> {
    const target = this.patients().find((p) => p.id === patientId);
    const isCurrentlyVisited = !!(
      target?.history?.[sessionDate]?.attended ?? target?.history?.[sessionDate]?.visited
    );
    return this.markVisit(patientId, sessionDate, !isCurrentlyVisited);
  }
}
