import { PatientService } from './patient.service.js';

describe('Patient Pagination Service Tests', () => {
  let service: PatientService;

  beforeEach(() => {
    service = new PatientService();
  });

  it('should fetch the first page with exactly 10 patients', async () => {
    const result = await service.getAllPatients({
      doctorId: 'usr_demo_001',
      page: 1,
      pageSize: 10,
      start: 0,
    });

    expect(result.items.length).toBe(10);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(10);
    expect(result.total).toBeGreaterThanOrEqual(25);
    expect(result.totalPages).toBeGreaterThanOrEqual(3);
    expect(result.items[0].name).toBe('Arjun Sharma');
  });

  it('should fetch the second page with the next 10 patients when next is triggered', async () => {
    const page1 = await service.getAllPatients({
      doctorId: 'usr_demo_001',
      page: 1,
      pageSize: 10,
      start: 0,
    });

    const page2 = await service.getAllPatients({
      doctorId: 'usr_demo_001',
      page: 2,
      pageSize: 10,
      start: 10,
    });

    expect(page2.items.length).toBe(10);
    expect(page2.page).toBe(2);
    expect(page2.pageSize).toBe(10);
    expect(page2.total).toBe(page1.total);

    // Verify disjoint sets of patients
    const page1Ids = page1.items.map((p) => p.id);
    const page2Ids = page2.items.map((p) => p.id);
    const hasOverlap = page2Ids.some((id) => page1Ids.includes(id));
    expect(hasOverlap).toBe(false);
  });

  it('should fetch the third page with the remaining patients', async () => {
    const page3 = await service.getAllPatients({
      doctorId: 'usr_demo_001',
      page: 3,
      pageSize: 10,
      start: 20,
    });

    expect(page3.items.length).toBeGreaterThanOrEqual(5);
    expect(page3.page).toBe(3);
  });

  it('should filter search queries with pagination', async () => {
    const result = await service.getAllPatients({
      doctorId: 'usr_demo_001',
      search: 'Sharma',
      page: 1,
      pageSize: 10,
      start: 0,
    });

    expect(result.items.length).toBeGreaterThanOrEqual(1);
    expect(result.items.every((p) => p.name.includes('Sharma') || p.phone.includes('Sharma'))).toBe(true);
  });
});
