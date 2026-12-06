import { PatientService } from '../services/patient.service.js';

async function testPagination() {
  console.log('--- STARTING PATIENT PAGINATION VERIFICATION ---');
  const service = new PatientService();

  // Test 1: Page 1 with pageSize = 10
  console.log('\n[Test 1] Requesting Page 1 (start: 0, pageSize: 10, page: 1)...');
  const page1 = await service.getAllPatients({
    doctorId: 'usr_demo_001',
    start: 0,
    pageSize: 10,
    page: 1,
  });

  console.log(`Page 1 Results: items count = ${page1.items.length}, total = ${page1.total}, totalPages = ${page1.totalPages}, page = ${page1.page}, pageSize = ${page1.pageSize}`);
  console.log(`Page 1 first patient: ${page1.items[0]?.name}, last patient: ${page1.items[page1.items.length - 1]?.name}`);
  
  if (page1.items.length !== 10) {
    throw new Error(`Expected exactly 10 patients on page 1, got ${page1.items.length}`);
  }
  if (page1.page !== 1) {
    throw new Error(`Expected page to be 1, got ${page1.page}`);
  }
  if (page1.total < 25) {
    throw new Error(`Expected total >= 25, got ${page1.total}`);
  }

  // Test 2: Page 2 (Next 10 patients)
  console.log('\n[Test 2] Requesting Page 2 (start: 10, pageSize: 10, page: 2) -> "Next" clicked...');
  const page2 = await service.getAllPatients({
    doctorId: 'usr_demo_001',
    start: 10,
    pageSize: 10,
    page: 2,
  });

  console.log(`Page 2 Results: items count = ${page2.items.length}, total = ${page2.total}, totalPages = ${page2.totalPages}, page = ${page2.page}, pageSize = ${page2.pageSize}`);
  console.log(`Page 2 first patient: ${page2.items[0]?.name}, last patient: ${page2.items[page2.items.length - 1]?.name}`);

  if (page2.items.length !== 10) {
    throw new Error(`Expected exactly 10 patients on page 2, got ${page2.items.length}`);
  }
  if (page2.page !== 2) {
    throw new Error(`Expected page to be 2, got ${page2.page}`);
  }

  // Verify Page 1 and Page 2 have disjoint patient sets
  const page1Ids = new Set(page1.items.map((p) => p.id));
  const overlap = page2.items.filter((p) => page1Ids.has(p.id));
  if (overlap.length > 0) {
    throw new Error(`Found overlapping patients between page 1 and page 2: ${overlap.map((o) => o.name).join(', ')}`);
  }
  console.log('✓ Page 1 and Page 2 contain completely unique, non-overlapping patients.');

  // Test 3: Page 3 (Remaining patients)
  console.log('\n[Test 3] Requesting Page 3 (start: 20, pageSize: 10, page: 3) -> "Next" clicked...');
  const page3 = await service.getAllPatients({
    doctorId: 'usr_demo_001',
    start: 20,
    pageSize: 10,
    page: 3,
  });

  console.log(`Page 3 Results: items count = ${page3.items.length}, total = ${page3.total}, totalPages = ${page3.totalPages}, page = ${page3.page}`);
  console.log(`Page 3 first patient: ${page3.items[0]?.name}, last patient: ${page3.items[page3.items.length - 1]?.name}`);

  if (page3.items.length < 5) {
    throw new Error(`Expected at least 5 patients on page 3, got ${page3.items.length}`);
  }
  if (page3.page !== 3) {
    throw new Error(`Expected page to be 3, got ${page3.page}`);
  }

  // Test 4: Search query with pagination
  console.log('\n[Test 4] Requesting Search for "Sharma" with pagination...');
  const searchResult = await service.getAllPatients({
    doctorId: 'usr_demo_001',
    search: 'Sharma',
    start: 0,
    pageSize: 10,
    page: 1,
  });

  console.log(`Search Results: count = ${searchResult.items.length}, total = ${searchResult.total}, totalPages = ${searchResult.totalPages}`);
  console.log(`Matching patients: ${searchResult.items.map((p) => p.name).join(', ')}`);

  if (searchResult.items.length === 0) {
    throw new Error('Expected to find search results for "Sharma"');
  }

  console.log('\n🎉 ALL PATIENT PAGINATION VERIFICATIONS PASSED SUCCESSFULLY!');
}

testPagination().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
